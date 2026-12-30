import SceneKit
import UIKit

/// Coast, paths and vegetation share one world coordinate system with lessons.
enum JourneyWorld {
    private static func c(_ hex: UInt32) -> UIColor { JourneyGeometry.color(hex) }

    static func build(in root: SCNNode) {
        let water = JourneyGeometry.shape(SCNPlane(width: 220,height: 220),c(0x65BFC3),SCNVector3(0,-2.4,-25),in: root)
        water.eulerAngles.x = -.pi/2
        water.geometry?.firstMaterial?.roughness.contents = 0.35
        terrain(in: root)
        for m in 0..<3 {
            let z = -Float(m)*19.2-7.2
            let props = SCNNode()
            for j in 0..<26 {
                let side: Float = j.isMultiple(of: 2) ? -1 : 1
                var x = side*(4.6+Float((j*7)%9)*0.47)
                if side < 0 { x = min(x,-6.5) }
                let pz = z-10.6+Float(j/2)*1.66
                if side > 0 { x = max(x,6.8+sin(pz*0.28)*0.9) }
                let position = SCNVector3(x,height(pz),pz)
                if j%5 == 0 {
                    palm(in: props,at: position,scale: 0.72+Float(j%4)*0.16,angle: Float(j)*0.7)
                } else if j%3 == 0 {
                    tree(in: props,at: position,scale: 0.7+Float(j%4)*0.17,seed: j)
                } else {
                    bush(in: props,at: position,scale: 0.5+Float(j%3)*0.14)
                }
                if j%2 == 0 {
                    rock(in: props,at: SCNVector3(x+0.7,height(pz+0.8)+0.08,pz+0.8),scale: 0.6+Float(j%3)*0.2)
                    flowers(in: props,at: SCNVector3(x-0.5,height(pz+0.5)+0.03,pz+0.5),seed: j)
                }
            }
            root.addChildNode(props.flattenedClone())
        }
        var route: [SCNVector3] = []
        for n in 1...12 {
            var p = JourneyGeometry.position(n); p.y -= 0.03; route.append(p)
        }
        ribbon(in: root,points: smooth(route),width: 1.05,color: c(0xCDA96D))
        ribbon(in: root,points: smooth(route).map { SCNVector3($0.x,$0.y+0.03,$0.z) },width: 0.77,color: c(0xF4DDA5))
        var river: [SCNVector3] = []
        for i in 0...88 {
            let z = 5.4-Float(i)*0.72
            let x = 5.3+sin(z*0.28)*0.9
            river.append(SCNVector3(x,height(z)+0.035,z))
        }
        ribbon(in: root,points: river,width: 0.92,color: c(0xD8CD9C))
        ribbon(in: root,points: river.map { SCNVector3($0.x,$0.y+0.012,$0.z) },width: 0.73,color: c(0x67C5C8))
        ribbon(in: root,points: river.map { SCNVector3($0.x+0.14,$0.y+0.019,$0.z) },width: 0.24,color: c(0x96DDD5))
        if let spring = river.last {
            JourneyGeometry.ball(root,c(0xD8CD9C),SCNVector3(spring.x,spring.y-0.025,spring.z),SCNVector3(1.65,0.08,1.35))
            JourneyGeometry.ball(root,c(0x79CDD0),SCNVector3(spring.x,spring.y+0.035,spring.z),SCNVector3(1.45,0.055,1.15))
            for j in 0..<7 {
                let a = Float(j)*0.85
                rock(in: root,at: SCNVector3(spring.x+cos(a)*1.65,spring.y+0.08,spring.z+sin(a)*1.3),scale: 0.25)
            }
        }
        let falls = [SCNVector3(6.20,0.42,5.3),SCNVector3(6.2,0.35,5.9),SCNVector3(6.2,-0.4,6.3),SCNVector3(6.2,-1.8,6.45),SCNVector3(6.2,-2.33,6.8)]
        ribbon(in: root,points: smooth(falls),width: 0.73,color: c(0x88D7D3))
        for j in 0..<5 { JourneyGeometry.ball(root,c(0xD9EFE2),SCNVector3(5.7+Float(j)*0.25,-2.3,6.8),SCNVector3(0.32,0.06,0.2)) }
        bridge(in: root,at: SCNVector3(6.18,height(-16.3)+0.12,-16.3))
        camp(in: root,at: SCNVector3(-6.2,0.5,-6.5))
        ruins(in: root,at: SCNVector3(-6.0,1.9,-43))
        volcano(in: root,at: SCNVector3(-6.3,1.0,-63),scale: 1.25)
        for i in 0..<22 {
            let x: Float = i.isMultiple(of: 2) ? -13-Float(i%3)*1.9 : 13+Float(i%3)*1.7
            let z = 12-Float(i)*3.5
            let ripple = JourneyGeometry.shape(SCNTorus(ringRadius: CGFloat(0.6+Float(i%3)*0.3),pipeRadius: 0.026),c(0x9DDCD6),SCNVector3(x,-2.34,z),scale: SCNVector3(1.8,0.4,0.8),in: root)
            ripple.opacity = 0.7
            if i%4 == 0 {
                rock(in: root,at: SCNVector3(x,-2.25,z),scale: 1.1)
            }
        }
        for m in 0..<3 {
            for i in 0..<7 {
                let z = -Float(m)*19.2+1-Float(i)*2.7
                let x: Float = i%2 == 0 ? -6.5-Float(i%3)*0.5 : 7.4+Float(i%3)*0.4
                if i%3 == 0 { palm(in: root,at: SCNVector3(x,height(z),z),scale: 0.95,angle: Float(i)) }
                else { tree(in: root,at: SCNVector3(x,height(z),z),scale: 0.85+Float(i%2)*0.25,seed: i) }
                bush(in: root,at: SCNVector3(x+0.6,height(z),z+0.6),scale: 0.7)
            }
        }
        // Quiet movement gives each clearing life without distracting from lessons.
        for i in 0..<8 {
            let z = -3-Float(i)*7
            let butterfly = SCNNode(); butterfly.name = "ambient.butterfly"
            butterfly.position = SCNVector3(i%2 == 0 ? -3.4 : 2.9,height(z)+1.4,z)
            JourneyGeometry.ball(butterfly,c(0x866D48),SCNVector3Zero,SCNVector3(0.04,0.07,0.18))
            for side: Float in [-1,1] {
                let wing = JourneyGeometry.ball(butterfly,c(i%2 == 0 ? 0xFFD68D : 0xF4B7A4),SCNVector3(side*0.16,0,0),SCNVector3(0.20,0.035,0.23))
                wing.name = side < 0 ? "wing.left" : "wing.right"
            }
            root.addChildNode(butterfly)
        }
        // Hills outside the playable route provide a horizon even at the bounds.
        for i in 0..<9 {
            let x = Float(i%2 == 0 ? -1 : 1)*(16+Float(i%3)*3.1)
            let z = -8-Float(i)*6.4
            JourneyGeometry.ball(root,c(0x7FADA0),SCNVector3(x,-2,z),SCNVector3(4.0,2.9+Float(i%3),4.8))
            for j in 0..<3 { tree(in: root,at: SCNVector3(x+Float(j-1)*1.1,0.8+Float(i%3)*0.5,z),scale: 0.95,seed: j) }
        }
    }

    /// A larger stone arena and expedition flags make the final two stops
    /// read as a destination even while their creatures remain locked.
    static func finale(in parent: SCNNode, boss: Bool) {
        let radius: Float = boss ? 2.85 : 2.45
        for i in 0..<13 {
            let a = Float(i)*2*Float.pi/13
            let stone = JourneyGeometry.shape(SCNBox(width: 0.66,height: 0.20,length: 0.36,chamferRadius: 0.08),c(boss ? 0x9E9584 : 0xABA3B8),SCNVector3(cos(a)*radius*1.02,0.23,sin(a)*radius*0.81),in: parent)
            stone.eulerAngles.y = -a + .pi/2
        }
        for side: Float in [-1,1] {
            let x = side*(radius+0.32)
            JourneyGeometry.link(SCNVector3(x,0,-0.6),SCNVector3(x,2.5,-0.6),radius: 0.055,color: c(0x816B53),in: parent)
            let p = UIBezierPath()
            p.move(to: CGPoint(x: 0,y: 0)); p.addLine(to: CGPoint(x: 0.75,y: 0))
            p.addLine(to: CGPoint(x: 0.75,y: -0.75)); p.addLine(to: CGPoint(x: 0.38,y: -0.55))
            p.addLine(to: CGPoint(x: 0,y: -0.75)); p.close()
            JourneyGeometry.shape(SCNShape(path: p,extrusionDepth: 0.035),c(boss ? 0xC78451 : 0x927BAA),SCNVector3(x,2.45,-0.6),in: parent)
            JourneyGeometry.ball(parent,c(0xE8C98A),SCNVector3(x,2.58,-0.6),SCNVector3(0.10,0.10,0.10))
        }
        let sign = SCNNode(); sign.position = SCNVector3(0,boss ? 5.25 : 5.1,-0.2)
        let billboard = SCNBillboardConstraint(); billboard.freeAxes = .all
        sign.constraints = [billboard]; parent.addChildNode(sign)
        JourneyGeometry.shape(SCNBox(width: boss ? 3.75 : 3.35,height: 0.65,length: 0.1,chamferRadius: 0.22),c(boss ? 0x815735 : 0x695777),in: sign)
        let text = SCNText(string: boss ? "БОСС · T. REX" : "ТВОЙ ДИНО",extrusionDepth: 0.012)
        text.font = .systemFont(ofSize: 0.34,weight: .heavy); text.flatness = 0.1
        let label = JourneyGeometry.shape(text,c(0xFFF5DE),in: sign)
        let box = label.boundingBox
        label.position = SCNVector3(-(box.max.x+box.min.x)/2,-(box.max.y+box.min.y)/2,0.07)
    }

    private static func height(_ z: Float) -> Float {
        func rise(_ start: Float) -> Float {
            let t = min(1,max(0,(-z-start)/5))
            return t*t*(3-2*t)*0.7
        }
        return 0.36+rise(14.2)+rise(33.4)
    }

    /// A single colored surface and shoreline removes seams between months.
    private static func terrain(in parent: SCNNode) {
        var vertices: [SCNVector3] = [], normals: [SCNVector3] = [], colors: [SIMD4<Float>] = [], indices: [Int32] = []
        let rows = 100, columns = 24
        var edges: [[SCNVector3]] = [[],[]]
        for row in 0...rows {
            let z = 9-Float(row)*0.77
            let taper = min(1,sqrt(max(0.002,min((9-z)/9,(z+68)/9))))
            let width = (10.1+0.55*sin(z*0.29)+0.35*cos(z*0.57))*taper
            for column in 0...columns {
                let x = (Float(column)/Float(columns)*2-1)*width
                let y = height(z)
                vertices.append(SCNVector3(x,y,z)); normals.append(SCNVector3(0,1,0))
                let variation = (sin(x*0.65+z*0.31)*cos(z*0.48)+1)*0.025
                let warm = min(1,max(0,(-z-16)/14))*(1-min(1,max(0,(-z-35)/14)))
                colors.append(SIMD4(0.49+variation+warm*0.10,0.69+variation+warm*0.03,0.39+variation+max(0,-z-38)*0.002,1))
                if row > 0 && column > 0 {
                    let a = Int32((row-1)*(columns+1)+column-1), b = a+1, c = Int32(row*(columns+1)+column-1), d = c+1
                    indices += [a,b,c,b,d,c]
                }
            }
            edges[0].append(SCNVector3(-width,height(z),z)); edges[1].append(SCNVector3(width,height(z),z))
        }
        let colorData = colors.withUnsafeBufferPointer { Data(buffer: $0) }
        let colorSource = SCNGeometrySource(data: colorData,semantic: .color,vectorCount: colors.count,usesFloatComponents: true,componentsPerVector: 4,bytesPerComponent: 4,dataOffset: 0,dataStride: 16)
        let mesh = SCNGeometry(sources: [SCNGeometrySource(vertices: vertices),SCNGeometrySource(normals: normals),colorSource],elements: [SCNGeometryElement(indices: indices,primitiveType: .triangles)])
        JourneyGeometry.shape(mesh,.white,in: parent)
        let border = edges[0]+edges[1].reversed()
        for band in 0..<2 {
            var v: [SCNVector3] = [], idx: [Int32] = []
            for p in border {
                let side: Float = p.x < 0 ? -1 : 1
                let inner = SCNVector3(p.x+(band == 0 ? 0 : side*0.7),p.y-(band == 0 ? 0.02 : 0.33),p.z)
                let outer = SCNVector3(p.x+side*(band == 0 ? 0.7 : 0.85),band == 0 ? p.y-0.33 : -2.35,p.z)
                v += [inner,outer]
            }
            for i in border.indices {
                let a = Int32(i*2), b = Int32(((i+1)%border.count)*2)
                idx += [a,b,a+1,a+1,b,b+1]
            }
            let edge = SCNGeometry(sources: [SCNGeometrySource(vertices: v)],elements: [SCNGeometryElement(indices: idx,primitiveType: .triangles)])
            JourneyGeometry.shape(edge,c(band == 0 ? 0xE8CB92 : 0xBCA078),in: parent).geometry?.firstMaterial?.isDoubleSided = true
        }
        // Small foreground clusters make the route feel embedded in the forest.
        for i in 0..<24 {
            let z = 3-Float(i)*2.6
            let side: Float = i%2 == 0 ? -1 : 1
            let x = side*(side < 0 ? 6.0 : 3.9)+side*Float(i%3)*0.25
            if i%4 == 0 { tree(in: parent,at: SCNVector3(x,height(z),z),scale: 0.65,seed: i) }
            else { bush(in: parent,at: SCNVector3(x,height(z),z),scale: 0.45) }
            flowers(in: parent,at: SCNVector3(x+0.4,height(z)+0.02,z+0.35),seed: i)
        }
    }

    static func animate(in root: SCNNode,reduced: Bool) {
        root.enumerateChildNodes { node,_ in
            guard node.name == "ambient.butterfly" else { return }
            node.removeAllActions()
            for wing in node.childNodes where wing.name?.hasPrefix("wing.") == true {
                wing.removeAllActions(); wing.eulerAngles.z = 0
                if !reduced {
                    let a: CGFloat = wing.name == "wing.left" ? -0.8 : 0.8
                    let flap = SCNAction.rotateBy(x: 0,y: 0,z: a,duration: 0.18)
                    flap.timingMode = .easeInEaseOut
                    wing.runAction(.repeatForever(.sequence([flap,flap.reversed()])))
                }
            }
            if !reduced {
                let drift = SCNAction.moveBy(x: 0.45,y: 0.3,z: -0.25,duration: 2.4)
                drift.timingMode = .easeInEaseOut
                node.runAction(.repeatForever(.sequence([drift,drift.reversed()])))
            }
        }
    }

    static func tree(in parent: SCNNode,at p: SCNVector3,scale: Float,seed: Int) {
        JourneyGeometry.contactShadow(in: parent,at: SCNVector3(p.x,p.y+0.012,p.z),width: CGFloat(scale)*2.7,depth: CGFloat(scale)*2.1)
        let tree = SCNNode(); tree.position = p; tree.scale = SCNVector3(scale,scale,scale)
        JourneyGeometry.tube(tree,c(0xA67B4F),[SIMD3(0,0,0),SIMD3(0.08,0.8,0),SIMD3(-0.12,1.65,0)],[0.19,0.15,0.09],sides: 8)
        for j in 0..<4 {
            let a = Float(j)*2.1+Float(seed)
            JourneyGeometry.ball(tree,c(j%2 == 0 ? 0x4B8E62 : 0x70A763),SCNVector3(cos(a)*0.4,1.4+Float(j)*0.27,sin(a)*0.4),SCNVector3(0.77,0.74,0.71))
        }
        parent.addChildNode(tree)
    }

    static func palm(in parent: SCNNode,at p: SCNVector3,scale: Float,angle: Float) {
        JourneyGeometry.contactShadow(in: parent,at: SCNVector3(p.x,p.y+0.013,p.z),width: CGFloat(scale)*2.3,depth: CGFloat(scale)*1.7)
        let palm = SCNNode(); palm.position = p; palm.scale = SCNVector3(scale,scale,scale); palm.eulerAngles.y = angle
        JourneyGeometry.tube(palm,c(0xBA9460),[SIMD3(0,0,0),SIMD3(0.12,1.1,0),SIMD3(0.43,2.2,0),SIMD3(0.65,2.65,0)],[0.22,0.17,0.13,0.09],sides: 9)
        for j in 0..<7 {
            let a = Float(j)*2*Float.pi/7
            let leaf = SCNNode(); leaf.position = SCNVector3(0.65,2.6,0); leaf.eulerAngles.y = a
            JourneyGeometry.tube(leaf,c(j%2 == 0 ? 0x418D65 : 0x64A86C),[SIMD3(0,0,0),SIMD3(0.55,0.34,0),SIMD3(1.2,0.28,0),SIMD3(1.72,-0.3,0)],[0.10,0.29,0.23,0.006],sides: 8)
            leaf.scale.z = 0.33; palm.addChildNode(leaf)
        }
        for j in 0..<3 { JourneyGeometry.ball(palm,c(0x8D6846),SCNVector3(0.53+Float(j)*0.16,2.4,0.15),SCNVector3(0.16,0.20,0.17)) }
        parent.addChildNode(palm)
    }

    static func bush(in parent: SCNNode,at p: SCNVector3,scale: Float) {
        for j in 0..<4 {
            let leaf = JourneyGeometry.ball(parent,c(j%2 == 0 ? 0x4B926C : 0x85B975),SCNVector3(p.x+Float(j-2)*0.24*scale,p.y+0.36*scale,p.z),SCNVector3(0.24*scale,0.69*scale,0.20*scale))
            leaf.eulerAngles.z = Float(j-2)*0.5
        }
    }

    static func rock(in parent: SCNNode,at p: SCNVector3,scale: Float) {
        let rock = JourneyGeometry.shape(SCNSphere(radius: 1),c(0xAAC0AC),p,scale: SCNVector3(scale,scale*0.65,scale*0.76),in: parent)
        (rock.geometry as? SCNSphere)?.segmentCount = 7
        rock.eulerAngles = SCNVector3(0.2,scale,0.1)
    }

    static func flowers(in parent: SCNNode,at p: SCNVector3,seed: Int) {
        for j in 0..<3 {
            let at = SCNVector3(p.x+Float(j)*0.24,p.y+0.09,p.z+Float(j%2)*0.27)
            JourneyGeometry.ball(parent,c(seed%3 == 0 ? 0xEDC36A : 0xE9B09C),at,SCNVector3(0.13,0.12,0.13))
            JourneyGeometry.ball(parent,c(0xFFF0C4),SCNVector3(at.x,at.y+0.10,at.z),SCNVector3(0.065,0.04,0.065))
        }
    }

    static func bridge(in parent: SCNNode,at p: SCNVector3) {
        let bridge = SCNNode(); bridge.position = p
        for j in 0..<10 {
            JourneyGeometry.shape(SCNBox(width: 0.32,height: 0.14,length: 1.4,chamferRadius: 0.06),c(j%2 == 0 ? 0xC89A60 : 0xDCB37A),SCNVector3(Float(j)*0.34-1.5,0.08+sin(Float(j)*0.35)*0.24,0),in: bridge)
        }
        for x: Float in [-1.6,1.6] { for z: Float in [-0.67,0.67] {
            JourneyGeometry.link(SCNVector3(x,-0.1,z),SCNVector3(x,0.88,z),radius: 0.075,color: c(0x987143),in: bridge)
        }}
        for z: Float in [-0.67,0.67] {
            JourneyGeometry.tube(bridge,c(0xC0A475),[SIMD3(-1.6,0.85,z),SIMD3(0,0.68,z),SIMD3(1.6,0.85,z)],[0.045,0.045,0.045],sides: 6)
        }
        parent.addChildNode(bridge)
    }

    static func camp(in parent: SCNNode,at p: SCNVector3) {
        let camp = SCNNode(); camp.position = p; camp.eulerAngles.y = 0.28
        let roof = JourneyGeometry.shape(SCNCone(topRadius: 0,bottomRadius: 1.2,height: 1.8),c(0xF1D8A5),SCNVector3(0,0.95,0),scale: SCNVector3(1,1,0.9),in: camp)
        (roof.geometry as? SCNCone)?.radialSegmentCount = 4
        roof.eulerAngles.y = .pi/4
        JourneyGeometry.shape(SCNBox(width: 0.65,height: 0.85,length: 0.1,chamferRadius: 0.20),c(0x5C7659),SCNVector3(0,0.5,0.8),in: camp)
        JourneyGeometry.link(SCNVector3(1.45,0,0),SCNVector3(1.45,2.5,0),radius: 0.06,color: c(0x8D704B),in: camp)
        let flag = JourneyGeometry.shape(SCNBox(width: 0.72,height: 0.44,length: 0.07,chamferRadius: 0.07),c(0xE7A85B),SCNVector3(1.79,2.23,0),in: camp)
        flag.eulerAngles.y = 0.2
        for j in 0..<3 { JourneyGeometry.shape(SCNBox(width: 0.5,height: 0.46,length: 0.5,chamferRadius: 0.05),c(0xBB925E),SCNVector3(-1.1,0.25,Float(j)*0.48),in: camp) }
        parent.addChildNode(camp)
    }

    static func ruins(in parent: SCNNode,at p: SCNVector3) {
        let ruins = SCNNode(); ruins.position = p
        for x: Float in [-1.1,1.1] { for j in 0..<4 {
            JourneyGeometry.shape(SCNBox(width: 0.64,height: 0.56,length: 0.72,chamferRadius: 0.1),c(0xB9BBA1),SCNVector3(x,Float(j)*0.55+0.2,0),in: ruins)
        }}
        JourneyGeometry.shape(SCNBox(width: 3,height: 0.64,length: 0.9,chamferRadius: 0.16),c(0xB2B59A),SCNVector3(0,2.27,0),in: ruins)
        bush(in: ruins,at: SCNVector3(-1.4,2.5,0),scale: 0.8)
        parent.addChildNode(ruins)
    }

    static func volcano(in parent: SCNNode,at p: SCNVector3,scale: Float) {
        let volcano = SCNNode(); volcano.position = p; volcano.scale = SCNVector3(scale,scale,scale)
        let cone = SCNCone(topRadius: 0.85,bottomRadius: 3.3,height: 4.2); cone.radialSegmentCount = 9
        JourneyGeometry.shape(cone,c(0x708D78),SCNVector3(0,1.7,0),in: volcano)
        JourneyGeometry.shape(SCNTorus(ringRadius: 0.83,pipeRadius: 0.18),c(0x9DA68A),SCNVector3(0,3.83,0),in: volcano)
        JourneyGeometry.shape(SCNCylinder(radius: 0.70,height: 0.03),c(0xE4A66B),SCNVector3(0,3.75,0),in: volcano)
        for i in 0..<4 {
            JourneyGeometry.ball(volcano,c(0xDCE7D9).withAlphaComponent(0.8),SCNVector3(Float(i)*0.2,4.6+Float(i)*0.6,0),SCNVector3(0.43+Float(i)*0.15,0.52,0.45))
        }
        parent.addChildNode(volcano)
    }

    private static func smooth(_ points: [SCNVector3]) -> [SCNVector3] {
        var out: [SCNVector3] = []
        for i in 0..<points.count-1 {
            let a = points[max(0,i-1)], b = points[i]
            let c = points[i+1], d = points[min(points.count-1,i+2)]
            for j in 0..<14 {
                let t = Float(j)/14
                func coordinate(_ av: Float,_ bv: Float,_ cv: Float,_ dv: Float) -> Float {
                    let linear: Float = (cv-av)*t
                    let q1: Float = 2*av-5*bv
                    let q2: Float = 4*cv-dv
                    let quadratic: Float = (q1+q2)*t*t
                    let c1: Float = 3*bv-av
                    let c2: Float = dv-3*cv
                    let cubic: Float = (c1+c2)*t*t*t
                    return (2*bv+linear+quadratic+cubic)*0.5
                }
                out.append(SCNVector3(coordinate(a.x,b.x,c.x,d.x),coordinate(a.y,b.y,c.y,d.y),coordinate(a.z,b.z,c.z,d.z)))
            }
        }
        out.append(points.last!); return out
    }

    private static func ribbon(in parent: SCNNode,points: [SCNVector3],width: Float,color: UIColor) {
        var vertices: [SCNVector3] = [], indices: [Int32] = []
        for i in points.indices {
            let p = SIMD3<Float>(points[i])
            let d = SIMD3<Float>(points[min(i+1,points.count-1)])-SIMD3<Float>(points[max(0,i-1)])
            let right = simd_normalize(SIMD3<Float>(-d.z,0,d.x))*width
            vertices += [SCNVector3(p-right),SCNVector3(p+right)]
            if i > 0 { let a = Int32((i-1)*2); indices += [a,a+1,a+2,a+1,a+3,a+2] }
        }
        let geometry = SCNGeometry(sources: [SCNGeometrySource(vertices: vertices),SCNGeometrySource(normals: vertices.map { _ in SCNVector3(0,1,0) })],elements: [SCNGeometryElement(indices: indices,primitiveType: .triangles)])
        JourneyGeometry.shape(geometry,color,in: parent).geometry?.firstMaterial?.isDoubleSided = true
    }
}
