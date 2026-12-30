import Foundation
import SceneKit

/**
 Сетка детали: разбор STL, правки и выгрузка обратно.

 Всё держится на одном массиве координат, и это осознанно. Model I/O умеет и
 читать, и писать STL, но тогда правки пришлось бы делать его средствами и
 верить, что при выгрузке он применит трансформации — а STL их не хранит
 вовсе. Свой массив снимает вопрос: и на экран, и в файл уходит ровно то, что
 посчитано здесь.

 Правки те же, что в вебе (`src/make/model.ts`), и это не дублирование ради
 симметрии: обе мастерские печатают на одном принтере, и деталь на 60 мм должна
 выйти одинаковой, откуда бы её ни отправили.
 */
struct PartMesh {
    /// По три вершины на треугольник, по три числа на вершину.
    private(set) var points: [Float]

    var triangles: Int { points.count / 9 }

    // MARK: - Чтение

    enum Trouble: LocalizedError {
        case notStl
        case empty

        var errorDescription: String? {
            switch self {
            case .notStl: return "Это не похоже на модель STL."
            case .empty: return "В файле нет геометрии."
            }
        }
    }

    /**
     Разобрать бинарный STL.

     Формат простой донельзя: 80 байт заголовка, число треугольников, дальше по
     50 байт на треугольник — нормаль, три вершины и два байта, которые никто
     не использует. Нормали пропускаем: они в файле часто мусорные, и всё равно
     считаются заново по вершинам.
     */
    init(stl: Data) throws {
        guard stl.count > 84 else { throw Trouble.notStl }

        let count = stl.withUnsafeBytes { raw in
            raw.loadUnaligned(fromByteOffset: 80, as: UInt32.self)
        }
        let expected = 84 + Int(count) * 50
        guard count > 0, stl.count >= expected else { throw Trouble.notStl }

        var out = [Float](repeating: 0, count: Int(count) * 9)
        stl.withUnsafeBytes { raw in
            for t in 0..<Int(count) {
                // +12: пропускаем нормаль, дальше три вершины подряд.
                let base = 84 + t * 50 + 12
                for v in 0..<9 {
                    out[t * 9 + v] = raw.loadUnaligned(
                        fromByteOffset: base + v * 4, as: Float32.self
                    )
                }
            }
        }
        points = out
    }

    private init(points: [Float]) { self.points = points }

    // MARK: - Габариты

    struct Box {
        var min: SIMD3<Float>
        var max: SIMD3<Float>
        var size: SIMD3<Float> { max - min }
        var centre: SIMD3<Float> { (max + min) / 2 }
    }

    func bounds() throws -> Box {
        guard points.count >= 9 else { throw Trouble.empty }
        var lo = SIMD3<Float>(repeating: .greatestFiniteMagnitude)
        var hi = SIMD3<Float>(repeating: -.greatestFiniteMagnitude)
        for i in stride(from: 0, to: points.count, by: 3) {
            let p = SIMD3(points[i], points[i + 1], points[i + 2])
            lo = SIMD3(Swift.min(lo.x, p.x), Swift.min(lo.y, p.y), Swift.min(lo.z, p.z))
            hi = SIMD3(Swift.max(hi.x, p.x), Swift.max(hi.y, p.y), Swift.max(hi.z, p.z))
        }
        return Box(min: lo, max: hi)
    }

    // MARK: - Правки

    /// Толщина подставки, мм. Тоньше — гнётся, толще — уже похоже на пенёк.
    private static let baseThickness: Float = 3
    /// Насколько подставка шире фигурки.
    private static let baseMargin: Float = 1.18
    /**
     Насколько фигурка утоплена в подставку.

     Без утопления она стоит на шайбе одной точкой: низ у сгенерированной
     модели выпуклый, и два тела касаются, но не пересекаются. Слайсер режет их
     по контуру каждого слоя, и в месте касания выходит шов в один периметр —
     фигурка отламывается пальцами.
     */
    private static let baseSink: Float = 1.2

    /**
     Применить правки.

     Порядок обязателен и неочевиден: сперва высота, потом поворот, и только
     потом подставка. Подставь её раньше — и масштаб растянет вместе с фигуркой
     саму шайбу, а её толщина поедет за размером героя.

     Высоту назначаем, а не умножаем: Meshy отдаёт модель в своих единицах, она
     может приехать высотой в единицу, а может в двести. Ребёнок говорит «шесть
     сантиметров» — деталь ровно такая, откуда бы она ни пришла.
     */
    func applying(_ edit: Edit) throws -> PartMesh {
        let raw = try bounds()
        guard raw.size.z > 0 else { throw Trouble.empty }

        let scale = edit.height / raw.size.z
        let angle = edit.turn * .pi / 180
        let cos = Foundation.cos(angle), sin = Foundation.sin(angle)

        var out = points
        for i in stride(from: 0, to: out.count, by: 3) {
            let x = out[i] * scale, y = out[i + 1] * scale, z = out[i + 2] * scale
            out[i] = x * cos - y * sin
            out[i + 1] = x * sin + y * cos
            out[i + 2] = z
        }

        var mesh = PartMesh(points: out)
        // Низ в ноль и середина над центром стола: слайсер кладёт деталь как
        // она лежит, поэтому это нужно и в файле, а не только на экране.
        let box = try mesh.bounds()
        mesh.move(by: SIMD3(-box.centre.x, -box.centre.y, -box.min.z))

        return edit.base ? try mesh.onBase() : mesh
    }

    private mutating func move(by d: SIMD3<Float>) {
        for i in stride(from: 0, to: points.count, by: 3) {
            points[i] += d.x; points[i + 1] += d.y; points[i + 2] += d.z
        }
    }

    /**
     Приклеить шайбу.

     Складываем два замкнутых тела простым сложением треугольников, без
     вычитания пересечения: слайсеру перекрытие не мешает, он режет по контуру
     каждого слоя, а булева геометрия стоила бы куда дороже.
     */
    private func onBase() throws -> PartMesh {
        let box = try bounds()
        let radius = Swift.max(box.size.x, box.size.y) / 2 * Self.baseMargin

        var lifted = self
        lifted.move(by: SIMD3(0, 0, Self.baseThickness - Self.baseSink))

        var out = Self.disc(radius: radius, height: Self.baseThickness)
        out.append(contentsOf: lifted.points)
        return PartMesh(points: out)
    }

    /// Цилиндр из треугольников: крышка, дно и бок.
    private static func disc(radius: Float, height: Float, segments: Int = 64) -> [Float] {
        var out: [Float] = []
        func add(_ a: SIMD3<Float>, _ b: SIMD3<Float>, _ c: SIMD3<Float>) {
            out.append(contentsOf: [a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z])
        }

        for i in 0..<segments {
            let t0 = Float(i) / Float(segments) * 2 * .pi
            let t1 = Float(i + 1) / Float(segments) * 2 * .pi
            let p0 = SIMD3(cos(t0) * radius, sin(t0) * radius, Float(0))
            let p1 = SIMD3(cos(t1) * radius, sin(t1) * radius, Float(0))

            add(SIMD3(0, 0, 0), p1, p0)                                        // дно
            add(SIMD3(0, 0, height), p0 + SIMD3(0, 0, height), p1 + SIMD3(0, 0, height))  // крышка
            add(p0, p1, p1 + SIMD3(0, 0, height))                              // бок
            add(p0, p1 + SIMD3(0, 0, height), p0 + SIMD3(0, 0, height))
        }
        return out
    }

    // MARK: - Наружу

    /// Бинарный STL. Ровно то, что уедет в слайсер или на карту принтера.
    func stlData() -> Data {
        var data = Data(count: 84)
        data.replaceSubrange(0..<80, with: Data("CJ workshop".utf8.prefix(80)) + Data(repeating: 0, count: 80 - Swift.min(11, 80)))
        var count = UInt32(triangles)
        data.replaceSubrange(80..<84, with: Data(bytes: &count, count: 4))

        data.reserveCapacity(84 + triangles * 50)
        for t in 0..<triangles {
            let i = t * 9
            let a = SIMD3(points[i], points[i + 1], points[i + 2])
            let b = SIMD3(points[i + 3], points[i + 4], points[i + 5])
            let c = SIMD3(points[i + 6], points[i + 7], points[i + 8])
            var n = simd_normalize(simd_cross(b - a, c - a))
            if n.x.isNaN { n = SIMD3(0, 0, 1) }

            for v in [n, a, b, c] {
                var x = v.x, y = v.y, z = v.z
                data.append(Data(bytes: &x, count: 4))
                data.append(Data(bytes: &y, count: 4))
                data.append(Data(bytes: &z, count: 4))
            }
            data.append(contentsOf: [0, 0])
        }
        return data
    }

    /// Геометрия для показа. Нормали считает SceneKit сам по треугольникам.
    func geometry() -> SCNGeometry {
        let vertices = points.withUnsafeBufferPointer { Data(buffer: $0) }
        let source = SCNGeometrySource(
            data: vertices,
            semantic: .vertex,
            vectorCount: points.count / 3,
            usesFloatComponents: true,
            componentsPerVector: 3,
            bytesPerComponent: MemoryLayout<Float>.size,
            dataOffset: 0,
            dataStride: MemoryLayout<Float>.size * 3
        )
        var indices = (0..<Int32(points.count / 3)).map { $0 }
        let element = SCNGeometryElement(
            data: indices.withUnsafeBufferPointer { Data(buffer: $0) },
            primitiveType: .triangles,
            primitiveCount: triangles,
            bytesPerIndex: MemoryLayout<Int32>.size
        )
        let geometry = SCNGeometry(sources: [source], elements: [element])
        geometry.firstMaterial?.isDoubleSided = true
        return geometry
    }
}
