import SceneKit
import SwiftUI

struct UniverseLayout {
    let size: CGSize
    var landscape: Bool { size.width > size.height*1.2 }
    func center(_ kind: Int) -> CGPoint {
        if landscape {
            return [CGPoint(x: 0.34,y: size.height < 600 ? 0.62 : 0.53),CGPoint(x: 0.73,y: 0.26),CGPoint(x: 0.85,y: 0.53),CGPoint(x: 0.73,y: 0.79)][kind]
        }
        return [CGPoint(x: 0.5,y: 0.405),CGPoint(x: 0.18,y: 0.735),CGPoint(x: 0.50,y: 0.785),CGPoint(x: 0.82,y: 0.735)][kind]
    }
    func diameter(_ kind: Int) -> CGFloat {
        let base = min(size.width,size.height)
        return kind == 0 ? min(base*0.72,size.height*(landscape ? (size.height < 600 ? 0.40 : 0.50) : 0.37)) : min(base*0.23,size.height*0.19)
    }
    func label(_ kind: Int) -> CGPoint {
        let center = center(kind)
        return CGPoint(x: center.x*size.width,y: center.y*size.height+diameter(kind)*(kind == 0 ? 0.47 : 0.64))
    }
}

struct JourneyUniverse: UIViewRepresentable {
    let reducedMotion: Bool
    let active: Bool
    let onSelect: (Int) -> Void
    func makeUIView(context: Context) -> UniverseView { UniverseView() }
    func updateUIView(_ view: UniverseView,context: Context) { view.onSelect = onSelect; view.configure(reduced: reducedMotion,active: active) }
}

final class UniverseView: SCNView {
    var onSelect: ((Int) -> Void)?
    private let cameraNode = SCNNode()
    private var planets: [SCNNode] = []
    private var reduced = true

    init() {
        super.init(frame: .zero,options: nil)
        backgroundColor = .clear
        addGestureRecognizer(UITapGestureRecognizer(target: self,action: #selector(tapPlanet(_:))))
        antialiasingMode = .multisampling4X
        preferredFramesPerSecond = 30
        let scene = SCNScene(); self.scene = scene
        JourneyGeometry.lightScene(scene,space: true)
        for kind in 0..<4 {
            let orbit = SCNNode(); orbit.name = "orbit.\(kind)"
            let planet = Self.planet(kind)
            planet.eulerAngles = SCNVector3(0.24,-0.35,kind == 0 ? -0.07 : 0.12)
            orbit.addChildNode(planet); scene.rootNode.addChildNode(orbit); planets.append(orbit)
        }
        cameraNode.camera = SCNCamera(); cameraNode.camera?.usesOrthographicProjection = true
        cameraNode.camera?.orthographicScale = 6
        cameraNode.position = SCNVector3(0,0,30)
        cameraNode.camera?.zFar = 90
        scene.rootNode.addChildNode(cameraNode); pointOfView = cameraNode
        for i in 0..<90 {
            let x = Float((i*137)%997)/997*28-14
            let y = Float((i*251)%991)/991*24-12
            let star = JourneyGeometry.ball(scene.rootNode,JourneyGeometry.color(i%3 == 0 ? 0x78B9C0 : 0xE5EACD),SCNVector3(x,y,-5),SCNVector3(i%8 == 0 ? 0.045 : 0.018, i%8 == 0 ? 0.045 : 0.018, i%8 == 0 ? 0.045 : 0.018))
            star.geometry?.firstMaterial?.lightingModel = .constant; star.opacity = i%3 == 0 ? 0.6 : 0.35
        }
        for i in 0..<3 {
            let ring = JourneyGeometry.shape(SCNTorus(ringRadius: CGFloat(3.2+Double(i)*2.0),pipeRadius: 0.005),JourneyGeometry.color(0x365B69),SCNVector3(0,-0.3,-3),scale: SCNVector3(1.15,1,1),in: scene.rootNode)
            ring.eulerAngles.x = .pi/2-0.24; ring.eulerAngles.y = 0.15; ring.opacity = 0.13
        }
    }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }


    @objc private func tapPlanet(_ tap: UITapGestureRecognizer) {
        for hit in hitTest(tap.location(in: self),options: nil) {
            var node: SCNNode? = hit.node
            while let candidate = node {
                if let name = candidate.name, name.hasPrefix("orbit."), let kind = Int(name.dropFirst(6)) {
                    onSelect?(kind); return
                }
                node = candidate.parent
            }
        }
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard bounds.height > 0 else { return }
        let layout = UniverseLayout(size: bounds.size)
        let aspect = Float(bounds.width/bounds.height)
        for kind in 0..<4 {
            let center = layout.center(kind), diameter = layout.diameter(kind)
            planets[kind].position = SCNVector3((Float(center.x)-0.5)*12*aspect,(0.5-Float(center.y))*12,0)
            let scale = Float(diameter/bounds.height)*12/4.5
            planets[kind].scale = SCNVector3(scale,scale,scale)
        }
    }

    func configure(reduced: Bool,active: Bool) {
        if self.reduced != reduced {
            self.reduced = reduced
            for (index,orbit) in planets.enumerated() {
                let planet = orbit.childNodes[0]
                planet.removeAllActions(); planet.position.y = 0
                if !reduced {
                    let up = SCNAction.moveBy(x: 0,y: 0.10,z: 0,duration: 2.5+Double(index)*0.3)
                    up.timingMode = .easeInEaseOut
                    planet.runAction(.repeatForever(.sequence([up,up.reversed()])))
                }
            }
        }
        isPlaying = active && !reduced; scene?.isPaused = !active
    }

    static func planet(_ kind: Int) -> SCNNode {
        let root = SCNNode(), c = JourneyGeometry.color
        if kind == 0 {
            JourneyGeometry.ball(root,c(0x70C6C5),SCNVector3(0,-0.2,0),SCNVector3(2.0,1.65,1.85))
            JourneyGeometry.ball(root,c(0x8EBB6A),SCNVector3(-0.17,0.76,0.35),SCNVector3(1.8,0.86,1.47))
            JourneyGeometry.ball(root,c(0xADD08C),SCNVector3(-0.35,1.05,0.49),SCNVector3(1.5,0.49,1.13))
            let dino = JourneyGeometry.dinosaur(kind: 2); dino.position = SCNVector3(-0.3,1.25,0.3); dino.scale = SCNVector3(0.59,0.59,0.59); dino.eulerAngles.y = -0.15
            root.addChildNode(dino)
            JourneyWorld.palm(in: root,at: SCNVector3(-1.1,1.0,0),scale: 0.5,angle: 0.7)
            JourneyWorld.tree(in: root,at: SCNVector3(0.85,1.1,-0.45),scale: 0.45,seed: 1)
            JourneyWorld.bush(in: root,at: SCNVector3(-0.15,1.21,1.2),scale: 0.7)
            JourneyWorld.rock(in: root,at: SCNVector3(1.42,0.75,0.6),scale: 0.35)
            JourneyWorld.flowers(in: root,at: SCNVector3(0.45,1.25,1.0),seed: 0)
            JourneyGeometry.ball(root,c(0xE8D4A1),SCNVector3(0.26,1.44,1.08),SCNVector3(0.65,0.055,0.35))
            JourneyGeometry.ball(root,c(0x74CCD0),SCNVector3(0.26,1.49,1.08),SCNVector3(0.53,0.032,0.27))
            JourneyGeometry.ball(root,c(0xE8D4A1),SCNVector3(1.1,-0.22,1.75),SCNVector3(0.51,0.18,0.26))
            JourneyGeometry.ball(root,c(0xA1C780),SCNVector3(1.1,-0.09,1.75),SCNVector3(0.42,0.10,0.20))
            JourneyWorld.palm(in: root,at: SCNVector3(1.15,-0.05,1.8),scale: 0.19,angle: 0.5)
            for j in 0..<3 {
                JourneyGeometry.ball(root,c(0xEBF4DA),SCNVector3(-1.3+Float(j)*0.32,-0.6,1.52),SCNVector3(0.36,0.15,0.18))
            }
        } else {
            let base = [c(0x63B9BF),c(0xDCA171),c(0x8E88B9)][kind-1]
            JourneyGeometry.ball(root,base,SCNVector3(0,-0.15,0),SCNVector3(1.70,1.5,1.60))
            JourneyGeometry.shape(SCNCylinder(radius: 1.2,height: 0.12),c(0xD5E1C1),SCNVector3(0,1.0,0),in: root)
            if kind == 1 {
                JourneyGeometry.shape(SCNBox(width: 1.3,height: 1.05,length: 1.0,chamferRadius: 0.25),c(0xF7E9C9),SCNVector3(0,1.7,0),in: root)
                JourneyGeometry.shape(SCNBox(width: 0.93,height: 0.48,length: 0.10,chamferRadius: 0.15),c(0x365766),SCNVector3(0,1.78,0.50),in: root)
                for x: Float in [-0.23,0.23] {
                    JourneyGeometry.ball(root,c(0x8CE0D3),SCNVector3(x,1.8,0.57),SCNVector3(0.13,0.15,0.04))
                    JourneyGeometry.shape(SCNCapsule(capRadius: 0.17,height: 0.75),c(0xECBC6A),SCNVector3(x*3.7,1.34,0),in: root)
                }
                JourneyGeometry.link(SCNVector3(0,2.1,0),SCNVector3(0,2.65,0),radius: 0.05,color: c(0xF7E9C9),in: root)
                JourneyGeometry.ball(root,c(0xF0B76C),SCNVector3(0,2.65,0),SCNVector3(0.16,0.16,0.16))
            } else if kind == 2 {
                let cube = JourneyGeometry.shape(SCNBox(width: 1.1,height: 1.1,length: 1.1,chamferRadius: 0.13),c(0xE8E6D5),SCNVector3(-0.2,1.58,0.2),in: root)
                cube.eulerAngles.y = 0.5
                JourneyGeometry.shape(SCNCone(topRadius: 0,bottomRadius: 0.43,height: 1.2),c(0x92C3BE),SCNVector3(0.65,1.6,-0.5),in: root)
                JourneyGeometry.ball(root,c(0xF0CF85),SCNVector3(-0.78,1.45,-0.15),SCNVector3(0.4,0.4,0.4))
                let ring = JourneyGeometry.shape(SCNTorus(ringRadius: 2.1,pipeRadius: 0.09),c(0xE7C994),SCNVector3(0,-0.15,0),in: root)
                ring.eulerAngles.z = 0.3
            } else {
                JourneyGeometry.shape(SCNBox(width: 2,height: 0.85,length: 0.9,chamferRadius: 0.3),c(0xF0E5D4),SCNVector3(0,1.6,0),in: root)
                JourneyGeometry.shape(SCNBox(width: 0.56,height: 0.17,length: 0.08,chamferRadius: 0.025),c(0x776991),SCNVector3(-0.5,1.64,0.48),in: root)
                JourneyGeometry.shape(SCNBox(width: 0.17,height: 0.56,length: 0.08,chamferRadius: 0.025),c(0x776991),SCNVector3(-0.5,1.64,0.48),in: root)
                JourneyGeometry.ball(root,c(0xE3AC89),SCNVector3(0.5,1.7,0.49),SCNVector3(0.16,0.16,0.04))
                JourneyGeometry.ball(root,c(0x85BBB0),SCNVector3(0.74,1.48,0.49),SCNVector3(0.12,0.12,0.04))
            }
        }
        return root
    }
}
