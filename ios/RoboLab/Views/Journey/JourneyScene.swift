import SceneKit
import SwiftUI

struct JourneyScene: UIViewRepresentable {
    let stops: [JourneyStop]
    let selected: Int
    let current: Int
    let completed: Set<Int>
    let available: Set<Int>
    let focusRequest: Int
    @Binding var zoom: CGFloat
    let trailingInset: CGFloat
    let reducedMotion: Bool
    let active: Bool
    let onSelect: (Int) -> Void
    var onReady: () -> Void = {}

    func makeUIView(context: Context) -> JourneySceneView {
        let view = JourneySceneView(stops: stops)
        view.onReady = onReady
        view.onSelect = onSelect
        view.onZoom = { zoom = $0 }
        view.configure(selected: selected, current: current, completed: completed, available: available,
                       focus: focusRequest, zoom: zoom, trailingInset: trailingInset, reduced: reducedMotion, active: active)
        return view
    }

    func updateUIView(_ view: JourneySceneView, context: Context) {
        view.onReady = onReady
        view.onSelect = onSelect
        view.onZoom = { zoom = $0 }
        view.configure(selected: selected, current: current, completed: completed, available: available,
                       focus: focusRequest, zoom: zoom, trailingInset: trailingInset, reduced: reducedMotion, active: active)
    }

    static func dismantleUIView(_ view: JourneySceneView, coordinator: ()) { view.stopClock() }
}

private final class JourneyAccessibilityStop: UIAccessibilityElement {
    var activate: (() -> Void)?
    override func accessibilityActivate() -> Bool { activate?(); return true }
}

/// Camera motion stays on the main thread; SceneKit renders the real geometry.
/// A fixed orientation plus bounded translation makes dragging predictable.
final class JourneySceneView: SCNView, SCNSceneRendererDelegate, UIGestureRecognizerDelegate {
    var onSelect: ((Int) -> Void)?
    var onReady: (() -> Void)?
    var onZoom: ((CGFloat) -> Void)?
    private var firstFrameReported = false
    private var ready = false
    private var accessibilityNeedsUpdate = true
    private let cameraNode = SCNNode()
    private var rings: [Int: SCNNode] = [:]
    private var signs: [Int: SCNNode] = [:]
    private var dinos: [Int: SCNNode] = [:]
    private var locks: [Int: SCNNode] = [:]
    private var disks: [Int: SCNNode] = [:]
    private var lockedState: [Int: Bool] = [:]
    private var elements: [JourneyAccessibilityStop] = []
    private var selected = 0
    private var current = 1
    private var lastFocus = -1
    private var reduced: Bool?
    private var cameraCenter = SIMD2<Float>(0, -9.6)
    private var destination = SIMD2<Float>(0, -9.6)
    private var velocity = SIMD2<Float>.zero
    private var panStart = SIMD2<Float>.zero
    private var dragging = false
    private var zoom: CGFloat = 1
    private var targetZoom: CGFloat = 1
    private var pinchStart: CGFloat = 1
    private var pinching = false
    private var trailingInset: CGFloat = 0
    private var clock: CADisplayLink?
    private var clockProxy: ClockProxy?
    private var lastTime: CFTimeInterval = 0
    private let stops: [JourneyStop]

    init(stops: [JourneyStop]) {
        self.stops = stops
        super.init(frame: .zero, options: nil)
        backgroundColor = JourneyGeometry.color(0x85C9C8)
        antialiasingMode = .multisampling4X
        preferredFramesPerSecond = 60
        autoenablesDefaultLighting = false
        allowsCameraControl = false
        accessibilityIdentifier = "journey.scene"
        build()
        delegate = self
        let pan = UIPanGestureRecognizer(target: self, action: #selector(pan(_:)))
        pan.maximumNumberOfTouches = 1
        pan.delegate = self
        addGestureRecognizer(pan)
        let pinch = UIPinchGestureRecognizer(target: self, action: #selector(pinch(_:)))
        pinch.delegate = self
        addGestureRecognizer(pinch)
        let tap = UITapGestureRecognizer(target: self, action: #selector(tap(_:)))
        tap.require(toFail: pan)
        tap.require(toFail: pinch)
        addGestureRecognizer(tap)
        for stop in stops {
            let item = JourneyAccessibilityStop(accessibilityContainer: self)
            item.accessibilityIdentifier = "journey.stop.\(stop.id)"
            item.accessibilityTraits = .button
            item.activate = { [weak self] in self?.onSelect?(stop.id) }
            elements.append(item)
        }
        accessibilityElements = elements
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }

    private func build() {
        let scene = SCNScene()
        scene.background.contents = backgroundColor
        self.scene = scene
        JourneyGeometry.lightScene(scene)
        let root = scene.rootNode
        JourneyWorld.build(in: root)
        scene.fogColor = JourneyGeometry.color(0xBCDCD2)
        scene.fogStartDistance = 45
        scene.fogEndDistance = 95
        for stop in stops {
            let position = JourneyGeometry.position(stop.id)
            let node = SCNNode(); node.name = "lesson:\(stop.id)"; node.position = position
            root.addChildNode(node)
            let finale = stop.isBoss || stop.isCreative
            let radius: CGFloat = stop.isBoss ? 2.85 : stop.isCreative ? 2.45 : 1.87
            let clearing = JourneyGeometry.shape(SCNCylinder(radius: radius, height: finale ? 0.24 : 0.06), JourneyGeometry.color(stop.isBoss ? 0xCEB994 : stop.isCreative ? 0xCEC5DB : stop.id == 3 ? 0x8CD1CB : 0xE2D59C), SCNVector3(0,finale ? 0.09 : 0.01,0), scale: SCNVector3(1.08,1,0.83), in: node)
            (clearing.geometry as? SCNCylinder)?.radialSegmentCount = 48
            if finale { JourneyWorld.finale(in: node, boss: stop.isBoss) }
            if stop.id == 3 {
                for j in 0..<7 {
                    let a = Float(j)*0.85
                    JourneyWorld.rock(in: node,at: SCNVector3(cos(a)*1.95,0.04,sin(a)*1.48),scale: 0.22+Float(j%3)*0.06)
                }
            }
            let ring = JourneyGeometry.shape(SCNTorus(ringRadius: radius+0.13, pipeRadius: 0.055), JourneyGeometry.color(0xFFF3C0), SCNVector3(0,finale ? 0.24 : 0.10,0), in: node)
            rings[stop.id] = ring
            JourneyGeometry.contactShadow(in: node,at: SCNVector3(0,finale ? 0.23 : 0.055,-0.12),width: finale ? 5.4 : 3.7,depth: finale ? 3.2 : 2.1)
            let dino = JourneyGeometry.dinosaur(kind: stop.creatureKind)
            dino.position = SCNVector3(stop.isBoss ? 0.45 : 0,stop.id == 3 ? -0.23 : finale ? 0.26 : 0.12,-0.18)
            let scale: Float = stop.isBoss ? 1.70 : 1.02
            dino.scale = SCNVector3(scale,scale,scale)
            node.addChildNode(dino); dinos[stop.id] = dino
            let sign = SCNNode(); sign.position = SCNVector3(stop.isCreative ? 1.05 : -0.10,0.78,finale ? 2.5 : 1.9)
            let billboard = SCNBillboardConstraint(); billboard.freeAxes = .all; sign.constraints = [billboard]
            node.addChildNode(sign); signs[stop.id] = sign
            let disk = SCNCylinder(radius: 0.48, height: 0.16)
            let badge = JourneyGeometry.shape(disk, JourneyGeometry.color(0x285C4F), in: sign)
            badge.eulerAngles.x = .pi/2; disks[stop.id] = badge
            let lock = SCNNode(); lock.position = SCNVector3(0.53,0.07,0.1)
            sign.addChildNode(lock); locks[stop.id] = lock
            let lockColor = UIColor(red: 0.16, green: 0.36, blue: 0.31, alpha: 1)
            JourneyGeometry.shape(SCNTorus(ringRadius: 0.13,pipeRadius: 0.045), lockColor, SCNVector3(0,0.11,0), in: lock).eulerAngles.x = .pi/2
            JourneyGeometry.shape(SCNBox(width: 0.32,height: 0.25,length: 0.1,chamferRadius: 0.045), lockColor, SCNVector3(0,-0.06,0), in: lock)
            let text = SCNText(string: "\(stop.id)", extrusionDepth: 0.02)
            text.font = .systemFont(ofSize: 0.48, weight: .heavy)
            text.flatness = 0.1
            let label = JourneyGeometry.shape(text, .white, SCNVector3(0,0,0.09), in: sign)
            let box = label.boundingBox
            label.position.x = -(box.max.x + box.min.x)/2
            label.position.y = -(box.max.y + box.min.y)/2
        }
        cameraNode.camera = SCNCamera()
        cameraNode.camera?.fieldOfView = 43
        cameraNode.camera?.screenSpaceAmbientOcclusionIntensity = 0.65
        cameraNode.camera?.screenSpaceAmbientOcclusionRadius = 1.7
        cameraNode.camera?.zNear = 0.1; cameraNode.camera?.zFar = 180
        cameraNode.camera?.wantsHDR = false
        root.addChildNode(cameraNode); pointOfView = cameraNode
        updateCamera()
    }

    func configure(selected: Int, current: Int, completed: Set<Int>, available: Set<Int>, focus: Int, zoom: CGFloat, trailingInset: CGFloat, reduced: Bool, active: Bool) {
        self.current = current
        self.trailingInset = trailingInset
        targetZoom = min(1.6, max(0.5, zoom))
        if reduced { self.zoom = targetZoom }
        if self.selected != selected {
            self.selected = selected
            for (n, ring) in rings { ring.isHidden = n != selected }
        }
        if self.reduced != reduced {
            self.reduced = reduced
            velocity = .zero
            lockedState.removeAll()
            if let root = scene?.rootNode { JourneyWorld.animate(in: root,reduced: reduced) }
        }
        if focus != lastFocus {
            let pos = JourneyGeometry.position(current)
            destination = SIMD2<Float>(0, pos.z)
            velocity = .zero
            if lastFocus == -1 || reduced { cameraCenter = destination }
            lastFocus = focus
            updateCamera()
        }
        for stop in stops {
            let n = stop.id
            let locked = !available.contains(n)
            locks[n]?.isHidden = !locked
            if lockedState[n] != locked, let dino = dinos[n] {
                JourneyGeometry.setLocked(dino, locked: locked)
                JourneyGeometry.animate(dino, phase: n, reduced: reduced || locked)
                disks[n]?.geometry?.firstMaterial?.diffuse.contents = JourneyGeometry.color(locked ? 0x758488 : 0x285C4F)
                lockedState[n] = locked
            }
        }
        for (i, item) in elements.enumerated() {
            let n = i+1
            item.accessibilityLabel = "Урок \(n), \(stops[i].title), \(n == current ? "текущий" : completed.contains(n) ? "пройден" : available.contains(n) ? "открыт" : "закрыт")"
            item.accessibilityTraits = n == selected ? [.button, .selected] : .button
        }
        isPlaying = active && !reduced
        scene?.isPaused = !active
        if active { startClock() } else { stopClock() }
        updateCamera()
    }

    override func layoutSubviews() { super.layoutSubviews(); updateCamera() }

    private var unitsPerPoint: Float {
        // Keep drag sensitivity consistent across screen sizes and rotation.
        11 / Float(max(1, min(bounds.width, bounds.height))) / Float(zoom)
    }

    private func updateCamera() {
        let aspect = Float(bounds.width / max(1, bounds.height))
        // The final terrace is higher and its landmarks are larger. Ease the
        // framing upward and back so both the boss and creative finish fit.
        let finale = min(1, max(0, (-cameraCenter.y-39)/12))
        let distance: Float = max(20, 20 / max(0.62, aspect)) * (1+finale*0.18) / Float(zoom)
        let direction = SIMD3<Float>(-0.12, 0.68, 0.72)
        let offset = Float(trailingInset / max(1, bounds.width)) * distance * 0.48
        let target = SIMD3<Float>(cameraCenter.x + offset, finale*1.5, cameraCenter.y)
        cameraNode.simdPosition = target + direction*distance
        cameraNode.look(at: SCNVector3(target))
        scene?.fogStartDistance = CGFloat(distance * 1.8)
        scene?.fogEndDistance = CGFloat(distance * 4.4)
        accessibilityNeedsUpdate = true
        updateAccessibility()
        #if DEBUG
        accessibilityValue = String(format: "camera:%.2f,%.2f;selected:%d;reduced:%d;ready:%d;zoom:%.2f", cameraCenter.x,cameraCenter.y,selected,reduced == true ? 1 : 0,ready ? 1 : 0,zoom)
        #endif
    }

    func renderer(_ renderer: SCNSceneRenderer,didRenderScene scene: SCNScene,atTime time: TimeInterval) {
        let firstFrame = !firstFrameReported
        firstFrameReported = true
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            // projectPoint uses the renderer's camera matrices. Refresh after
            // drawing too, especially when Reduce Motion makes zoom immediate.
            if self.accessibilityNeedsUpdate {
                self.accessibilityNeedsUpdate = false
                self.updateAccessibility()
            }
            guard firstFrame else { return }
            self.ready = true
            self.updateCamera()
            self.onReady?()
        }
    }

    private func updateAccessibility() {
        guard bounds.width > 0 else { return }
        for (i, item) in elements.enumerated() {
            guard let sign = signs[i+1] else { continue }
            let point = projectPoint(sign.worldPosition)
            let rect = CGRect(x: CGFloat(point.x)-28, y: CGFloat(point.y)-28, width: 56, height: 56)
            item.accessibilityFrameInContainerSpace = rect
            item.accessibilityElementsHidden = point.z < 0 || point.z > 1 || !bounds.intersects(rect)
        }
    }

    private func bounded(_ value: SIMD2<Float>) -> SIMD2<Float> {
        SIMD2<Float>(min(3.2,max(-3.2,value.x)), min(2,max(-52,value.y)))
    }

    private func panOffset(_ point: CGPoint) -> SIMD2<Float> {
        if abs(point.x) < abs(point.y)*0.4 {
            return SIMD2(0,-Float(point.y)*unitsPerPoint/0.68)
        }
        let horizontal = -Float(point.x)*unitsPerPoint
        let vertical = Float(point.y)*unitsPerPoint/0.68
        return SIMD2(horizontal*0.986+vertical*0.164,horizontal*0.164-vertical*0.986)
    }

    @objc private func pinch(_ gesture: UIPinchGestureRecognizer) {
        if gesture.state == .began {
            pinchStart = zoom; velocity = .zero; dragging = false
            destination = cameraCenter; pinching = true
        }
        if gesture.state == .began || gesture.state == .changed {
            zoom = min(1.6, max(0.5, pinchStart * gesture.scale))
            targetZoom = zoom
            updateCamera()
            onZoom?(zoom)
        }
        if gesture.state == .ended || gesture.state == .cancelled || gesture.state == .failed { pinching = false }
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        (gestureRecognizer is UIPinchGestureRecognizer && otherGestureRecognizer is UIPanGestureRecognizer)
            || (gestureRecognizer is UIPanGestureRecognizer && otherGestureRecognizer is UIPinchGestureRecognizer)
    }

    @objc private func pan(_ gesture: UIPanGestureRecognizer) {
        guard !pinching else { return }
        let translation = gesture.translation(in: self)
        switch gesture.state {
        case .began:
            dragging = true; velocity = .zero; panStart = cameraCenter; destination = cameraCenter
        case .changed:
            destination = bounded(panStart + panOffset(translation))
            if reduced == true { cameraCenter = destination; updateCamera() }
        case .ended:
            dragging = false
            let v = gesture.velocity(in: self)
            velocity = reduced == true ? .zero : panOffset(v)
            let speed = simd_length(velocity)
            if speed > 18 { velocity *= 18/speed }
        case .cancelled, .failed:
            dragging = false; velocity = .zero; destination = cameraCenter
        default: break
        }
    }

    @objc private func tap(_ gesture: UITapGestureRecognizer) {
        let point = gesture.location(in: self)
        // Numbered markers have a minimum touch target and take priority over
        // nearby large creatures. Tapping a creature elsewhere still selects it.
        let nearest = signs.compactMap { n, sign -> (Int, CGFloat)? in
            let p = projectPoint(sign.worldPosition)
            guard p.z > 0, p.z < 1 else { return nil }
            let distance = hypot(CGFloat(p.x)-point.x, CGFloat(p.y)-point.y)
            return distance < 32 ? (n,distance) : nil
        }.min { $0.1 < $1.1 }
        if let nearest { onSelect?(nearest.0); return }
        for hit in hitTest(point, options: [.searchMode: SCNHitTestSearchMode.all.rawValue]) {
            var node: SCNNode? = hit.node
            while let candidate = node {
                if let name = candidate.name, name.hasPrefix("lesson:"), let n = Int(name.dropFirst(7)) {
                    onSelect?(n); return
                }
                node = candidate.parent
            }
        }
    }

    private func startClock() {
        guard clock == nil else { return }
        let proxy = ClockProxy(); proxy.owner = self; clockProxy = proxy
        let display = CADisplayLink(target: proxy, selector: #selector(ClockProxy.tick(_:)))
        display.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
        display.add(to: .main, forMode: .common)
        clock = display; lastTime = 0
    }

    func stopClock() { clock?.invalidate(); clock = nil; clockProxy = nil; lastTime = 0 }

    fileprivate func tick(_ display: CADisplayLink) {
        let dt = Float(lastTime == 0 ? 1/60 : min(0.05,display.timestamp-lastTime))
        lastTime = display.timestamp
        if abs(zoom-targetZoom) > 0.001 {
            zoom += (targetZoom-zoom) * CGFloat(reduced == true ? 1 : 1-exp(-13*dt))
            if abs(zoom-targetZoom) < 0.001 { zoom = targetZoom }
            updateCamera()
        }
        if !dragging && simd_length(velocity) > 0.02 {
            destination = bounded(destination + velocity*dt)
            velocity *= exp(-5.5*dt)
        }
        if simd_distance(cameraCenter,destination) > 0.001 {
            cameraCenter += (destination-cameraCenter) * (reduced == true ? 1 : 1-exp(-13*dt))
            updateCamera()
        } else if cameraCenter != destination {
            cameraCenter = destination
            updateCamera()
        }
    }

    private final class ClockProxy: NSObject {
        weak var owner: JourneySceneView?
        @objc func tick(_ display: CADisplayLink) { owner?.tick(display) }
    }
}
