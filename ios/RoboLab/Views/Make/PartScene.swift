import SceneKit
import SwiftUI

/**
 Деталь на столе принтера.

 Сцена стоит Z вверх, как в слайсере: стол — это плоскость XY, высота — Z.
 У SceneKit по умолчанию вверх Y, поэтому всю сцену кладём на бок одним
 поворотом корня. Так модель из Meshy ложится на стол той же стороной, что и
 при печати, и то, что ребёнок видит, совпадает с тем, что выйдет из принтера.

 Стол рисуем всегда, даже когда деталь маленькая: без него «шесть сантиметров»
 не с чем сравнить, а с ним сразу видно, много это или мало.
 */
struct PartScene: UIViewRepresentable {
    let mesh: PartMesh
    let bed: SIMD3<Float>
    let fits: Bool

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        // Крутить пальцем — да, но не улетать: камеру держим на цели.
        view.allowsCameraControl = true
        view.defaultCameraController.interactionMode = .orbitTurntable
        view.defaultCameraController.inertiaEnabled = true
        view.scene = build()
        return view
    }

    func updateUIView(_ view: SCNView, context: Context) {
        guard let root = view.scene?.rootNode.childNode(withName: "part", recursively: true) else {
            view.scene = build()
            return
        }
        root.geometry = paint(mesh.geometry())
    }

    // MARK: - Сборка

    private func build() -> SCNScene {
        let scene = SCNScene()

        // Кладём мир на бок: дальше всё считается в координатах слайсера.
        let world = SCNNode()
        world.eulerAngles.x = -.pi / 2
        scene.rootNode.addChildNode(world)

        world.addChildNode(plate())

        let part = SCNNode(geometry: paint(mesh.geometry()))
        part.name = "part"
        world.addChildNode(part)

        scene.rootNode.addChildNode(light(SCNVector3(120, 220, 160), 900))
        scene.rootNode.addChildNode(light(SCNVector3(-140, 90, -60), 350))
        let ambient = SCNNode()
        ambient.light = SCNLight()
        ambient.light?.type = .ambient
        ambient.light?.intensity = 420
        scene.rootNode.addChildNode(ambient)

        scene.rootNode.addChildNode(camera())
        return scene
    }

    /// Оранжевая, пока влезает; красная, когда нет. Цвет здесь несёт смысл, а
    /// не украшает: «не поместится» надо видеть раньше, чем читать.
    private func paint(_ geometry: SCNGeometry) -> SCNGeometry {
        let material = SCNMaterial()
        material.diffuse.contents = fits
            ? UIColor(red: 1.0, green: 0.69, blue: 0.13, alpha: 1)
            : UIColor(red: 1.0, green: 0.36, blue: 0.36, alpha: 1)
        material.roughness.contents = 0.55
        material.metalness.contents = 0.0
        material.isDoubleSided = true
        material.lightingModel = .physicallyBased
        geometry.materials = [material]
        return geometry
    }

    /// Стол: плита и сетка по сантиметру.
    private func plate() -> SCNNode {
        let node = SCNNode()

        let floor = SCNPlane(width: CGFloat(bed.x), height: CGFloat(bed.y))
        floor.firstMaterial?.diffuse.contents = UIColor.secondarySystemFill
        floor.firstMaterial?.isDoubleSided = true
        let slab = SCNNode(geometry: floor)
        slab.position = SCNVector3(0, 0, -0.2)
        node.addChildNode(slab)

        let step: Float = 10
        var lines: [SCNVector3] = []
        var x = -bed.x / 2
        while x <= bed.x / 2 {
            lines += [SCNVector3(x, -bed.y / 2, 0), SCNVector3(x, bed.y / 2, 0)]
            x += step
        }
        var y = -bed.y / 2
        while y <= bed.y / 2 {
            lines += [SCNVector3(-bed.x / 2, y, 0), SCNVector3(bed.x / 2, y, 0)]
            y += step
        }

        let source = SCNGeometrySource(vertices: lines)
        let indices = (0..<Int32(lines.count)).map { $0 }
        let element = SCNGeometryElement(indices: indices, primitiveType: .line)
        let grid = SCNGeometry(sources: [source], elements: [element])
        grid.firstMaterial?.diffuse.contents = UIColor.separator
        grid.firstMaterial?.lightingModel = .constant
        node.addChildNode(SCNNode(geometry: grid))

        return node
    }

    private func light(_ at: SCNVector3, _ power: CGFloat) -> SCNNode {
        let node = SCNNode()
        node.light = SCNLight()
        node.light?.type = .directional
        node.light?.intensity = power
        node.position = at
        node.look(at: SCNVector3Zero)
        return node
    }

    /// Отводим камеру так, чтобы в кадр попал весь стол: деталь может оказаться
    /// и в сантиметр, и почти во весь стол, а вид должен остаться тем же.
    private func camera() -> SCNNode {
        let node = SCNNode()
        node.camera = SCNCamera()
        node.camera?.fieldOfView = 42
        node.camera?.zFar = 4000
        let away = Double(max(bed.x, bed.y)) * 1.5
        node.position = SCNVector3(0, away * 0.55, away * 0.85)
        node.look(at: SCNVector3(0, 0, 0))
        return node
    }
}
