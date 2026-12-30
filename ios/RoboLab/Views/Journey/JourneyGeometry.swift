import SceneKit
import UIKit

enum JourneyGeometry {
    static func color(_ hex: UInt32) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 255)/255, green: CGFloat((hex >> 8) & 255)/255,
                blue: CGFloat(hex & 255)/255, alpha: 1)
    }
    static let mint = color(0x6EAE63)
    static let sand = color(0xEDD2A1)
    static let ink = color(0x193F43)
    static let colors: [UIColor] = [color(0x49A981), color(0xEFA653), color(0x45AFBD), color(0xAE81BB)]

    static func material(_ color: UIColor) -> SCNMaterial {
        let m = SCNMaterial()
        m.diffuse.contents = color
        m.roughness.contents = 0.72
        m.specular.contents = color.withAlphaComponent(0.22)
        m.lightingModel = .physicallyBased
        return m
    }

    @discardableResult
    static func shape(_ geometry: SCNGeometry, _ color: UIColor, _ at: SCNVector3 = SCNVector3Zero,
                      scale: SCNVector3 = SCNVector3(1, 1, 1), in parent: SCNNode) -> SCNNode {
        geometry.materials = [material(color)]
        let node = SCNNode(geometry: geometry)
        node.position = at; node.scale = scale
        parent.addChildNode(node)
        return node
    }

    @discardableResult
    static func ball(_ parent: SCNNode, _ color: UIColor, _ at: SCNVector3, _ scale: SCNVector3) -> SCNNode {
        let sphere = SCNSphere(radius: 1); sphere.segmentCount = 32
        return shape(sphere, color, at, scale: scale, in: parent)
    }

    static func link(_ a: SCNVector3, _ b: SCNVector3, radius: CGFloat, color: UIColor, in parent: SCNNode) {
        let delta = SIMD3<Float>(b.x-a.x, b.y-a.y, b.z-a.z)
        let cylinder = SCNCylinder(radius: radius, height: CGFloat(simd_length(delta)))
        cylinder.radialSegmentCount = 10
        let node = shape(cylinder, color, SCNVector3((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2), in: parent)
        node.simdOrientation = simd_quatf(from: SIMD3<Float>(0,1,0), to: simd_normalize(delta))
    }

    /// A tapered, curved mesh, used for tails, necks, horns and palm fronds.
    @discardableResult
    static func tube(_ parent: SCNNode, _ color: UIColor, _ points: [SIMD3<Float>], _ radii: [Float], sides: Int = 12) -> SCNNode {
        // Sample the curve densely, then transport one frame along it. Choosing a
        // new reference axis at every ring twists the mesh at vertical bends.
        func curve(_ a: Float, _ b: Float, _ c: Float, _ d: Float, _ t: Float) -> Float {
            let t2 = t*t, t3 = t2*t
            let p = 2*b + (c-a)*t
            let q = (2*a-5*b+4*c-d)*t2
            let r = (-a+3*b-3*c+d)*t3
            return (p+q+r)*0.5
        }
        var samples: [SIMD3<Float>] = [], widths: [Float] = []
        for i in 0..<(points.count-1) {
            let a = points[max(0,i-1)], b = points[i], c = points[i+1], d = points[min(points.count-1,i+2)]
            for step in 0..<8 {
                let t = Float(step)/8
                samples.append(SIMD3(curve(a.x,b.x,c.x,d.x,t),curve(a.y,b.y,c.y,d.y,t),curve(a.z,b.z,c.z,d.z,t)))
                widths.append(max(0.001,curve(radii[max(0,i-1)],radii[i],radii[i+1],radii[min(radii.count-1,i+2)],t)))
            }
        }
        samples.append(points.last!); widths.append(radii.last!)
        var vertices: [SCNVector3] = [], normals: [SCNVector3] = [], indices: [Int32] = []
        var previous = simd_normalize(samples[1]-samples[0])
        var right = simd_normalize(simd_cross(previous,abs(previous.y) > 0.9 ? SIMD3<Float>(1,0,0) : SIMD3<Float>(0,1,0)))
        for i in samples.indices {
            let tangent = simd_normalize(samples[min(i+1,samples.count-1)]-samples[max(0,i-1)])
            right = simd_quatf(from: previous,to: tangent).act(right)
            right = simd_normalize(right-tangent*simd_dot(right,tangent))
            let up = simd_cross(right,tangent)
            previous = tangent
            for j in 0..<sides {
                let angle = Float(j)*2*Float.pi/Float(sides)
                let normal = right*cos(angle)+up*sin(angle)
                vertices.append(SCNVector3(samples[i]+normal*widths[i])); normals.append(SCNVector3(normal))
                if i > 0 {
                    let a = Int32((i-1)*sides+j), b = Int32((i-1)*sides+(j+1)%sides)
                    let c = Int32(i*sides+j), d = Int32(i*sides+(j+1)%sides)
                    indices += [a,c,b,b,c,d]
                }
            }
        }
        for end in [0,samples.count-1] {
            let center = Int32(vertices.count)
            vertices.append(SCNVector3(samples[end])); normals.append(SCNVector3(0,end == 0 ? -1 : 1,0))
            for j in 0..<sides {
                let a = Int32(end*sides+j), b = Int32(end*sides+(j+1)%sides)
                indices += end == 0 ? [center,b,a] : [center,a,b]
            }
        }
        let geometry = SCNGeometry(sources: [SCNGeometrySource(vertices: vertices),SCNGeometrySource(normals: normals)],
                                   elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)])
        let node = shape(geometry,color,in: parent)
        node.geometry?.firstMaterial?.isDoubleSided = true
        return node
    }

    private static let contactMaterial: SCNMaterial = {
        let image = UIGraphicsImageRenderer(size: CGSize(width: 128,height: 128)).image { context in
            let colors = [UIColor.black.withAlphaComponent(0.25).cgColor,UIColor.black.withAlphaComponent(0.12).cgColor,UIColor.clear.cgColor] as CFArray
            let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),colors: colors,locations: [0,0.45,1])!
            context.cgContext.drawRadialGradient(gradient,startCenter: CGPoint(x: 64,y: 64),startRadius: 0,endCenter: CGPoint(x: 64,y: 64),endRadius: 64,options: [])
        }
        let material = SCNMaterial(); material.diffuse.contents = image
        material.lightingModel = .constant; material.writesToDepthBuffer = false
        return material
    }()

    static func contactShadow(in parent: SCNNode,at: SCNVector3,width: CGFloat,depth: CGFloat) {
        let plane = SCNPlane(width: width,height: depth); plane.materials = [contactMaterial]
        let shadow = SCNNode(geometry: plane); shadow.position = at; shadow.eulerAngles.x = -.pi/2
        shadow.castsShadow = false; parent.addChildNode(shadow)
    }

    static func lightScene(_ scene: SCNScene, space: Bool = false) {
        let ambient = SCNNode(); ambient.light = SCNLight(); ambient.light?.type = .ambient
        ambient.light?.intensity = space ? 400 : 340
        ambient.light?.color = color(space ? 0xBDCCF5 : 0xC7E0E4)
        scene.rootNode.addChildNode(ambient)
        let sun = SCNNode(); sun.light = SCNLight(); sun.light?.type = .directional
        sun.light?.intensity = space ? 1100 : 850
        sun.light?.color = color(0xFFF0D2)
        sun.light?.castsShadow = true; sun.light?.shadowMode = .deferred
        sun.light?.shadowRadius = 6; sun.light?.shadowSampleCount = 16
        sun.light?.shadowColor = color(0x213E47).withAlphaComponent(0.30)
        sun.light?.shadowMapSize = CGSize(width: 2048,height: 2048)
        sun.light?.orthographicScale = 48
        sun.eulerAngles = SCNVector3(-0.85,-0.55,-0.3)
        scene.rootNode.addChildNode(sun)
        let rim = SCNNode(); rim.light = SCNLight(); rim.light?.type = .directional
        rim.light?.intensity = 240; rim.light?.color = color(0xB7E7EC)
        rim.eulerAngles = SCNVector3(-0.35,2.5,0); scene.rootNode.addChildNode(rim)
    }

    static func position(_ number: Int) -> SCNVector3 {
        let xs: [Float] = [-2.5, 0.8, -1.7, 1.8, 1.2, -2.4, 0.8, -1.5, -2.6, 0.9, -1.6, 0.8]
        let z: Float = number == 12 ? -57.5 : number == 11 ? -49 : -Float(number-1)*4.8
        return SCNVector3(xs[number-1],Float((number-1)/4)*0.7+0.5,z)
    }

    static func dinosaur(kind: Int) -> SCNNode {
        let root = SCNNode()
        let body = SCNNode(); body.name = "breath"; root.addChildNode(body)
        let skin: UIColor = [1:color(0x65AF79),2:color(0xF1AF5E),3:color(0x42B9BD),4:color(0xAB8BC3),
                             5:color(0xEFA479),6:color(0x67A5C1),7:color(0x81CBB5),8:color(0xCF8A75),
                             9:color(0x89AD6C),10:color(0x65AB81),11:color(0xBD86C3),12:color(0xE7BB60)][kind]!
        let cream = color(0xFFF0C7)
        if kind == 12 {
            let glyph = SCNText(string: "?", extrusionDepth: 0.38)
            let font = UIFont.systemFont(ofSize: 4.9, weight: .black)
            glyph.font = UIFont(descriptor: font.fontDescriptor.withDesign(.rounded) ?? font.fontDescriptor, size: 4.9)
            glyph.flatness = 0.06; glyph.chamferRadius = 0.07
            let question = shape(glyph,color(0xAC87C6),in: body)
            let box = question.boundingBox
            question.position = SCNVector3(-(box.max.x+box.min.x)/2,0.65-box.min.y,-0.15)
            question.eulerAngles.y = -0.16
            // Loose studded pieces hint at an invention, without revealing a model.
            for i in 0..<3 {
                let brick = SCNNode()
                brick.position = SCNVector3(Float(i-1)*1.02,0.24,0.42+Float(i%2)*0.3)
                brick.eulerAngles.y = Float(i-1)*0.4; body.addChildNode(brick)
                shape(SCNBox(width: 0.78,height: 0.28,length: 0.45,chamferRadius: 0.045),skin,in: brick)
                for x: Float in [-0.2,0.2] {
                    shape(SCNCylinder(radius: 0.12,height: 0.10),cream,SCNVector3(x,0.18,0),in: brick)
                }
            }
            return root
        }
        if kind == 7 {
            ball(body,skin,SCNVector3(0,1.15,0),SCNVector3(0.85,0.24,0.25))
            tube(body,skin,[SIMD3(-0.4,1.15,0),SIMD3(-1,1.08,0),SIMD3(-1.8,1.1,0)],[0.2,0.14,0.025])
            for side: Float in [-1,1] {
                for x: Float in [-0.4,0.2] {
                    let wing = ball(body,color(0xD1F0DF).withAlphaComponent(0.87),SCNVector3(x,1.22,side*0.8),SCNVector3(0.42,0.035,1.0))
                    wing.eulerAngles.y = side*(x+0.2)*0.6
                }
            }
            ball(body,skin,SCNVector3(0.85,1.2,0),SCNVector3(0.38,0.3,0.4))
            eyes(body,at: SIMD3(0.93,1.27,0),width: 0.35,size: 0.2)
            for i in 0..<7 {
                let x = -0.5-Float(i)*0.16
                ball(body,skin.darker,SCNVector3(x,1.19,0),SCNVector3(0.025,0.15-Float(i)*0.014,0.16-Float(i)*0.015))
            }
            for side: Float in [-1,1] {
                tube(body,ink,[SIMD3(0.9,1.42,side*0.15),SIMD3(1.12,1.64,side*0.27),SIMD3(1.24,1.62,side*0.3)],[0.025,0.018,0.007],sides: 6)
                for x: Float in [-0.4,0.2] {
                    tube(body,color(0xA3CDBB),[SIMD3(x,1.265,side*0.2),SIMD3(x,1.265,side*0.9),SIMD3(x-0.1,1.265,side*1.65)],[0.015,0.013,0.002],sides: 6)
                }
            }
            return root
        }
        let flying = kind == 5, swimmer = kind == 3, rex = kind == 10
        ball(body,skin,SCNVector3(0,0.92,0),SCNVector3(rex ? 0.80 : 1.13,rex ? 1.05 : 0.65,0.60))
        ball(body,cream,SCNVector3(0.10,0.66,0.33),SCNVector3(0.78,0.43,0.31))
        if swimmer {
            for x: Float in [-0.6,0.65] { for side: Float in [-1,1] {
                let flipper = ball(body,skin,SCNVector3(x,0.43,side*0.71),SCNVector3(0.52,0.12,0.69))
                flipper.eulerAngles.y = side*0.5
                for j in 0..<3 {
                    let t = Float(j-1)*0.12
                    tube(body,skin.darker,[SIMD3(x+t,0.53,side*0.72),SIMD3(x+t-0.1,0.51,side*1.0),SIMD3(x+t-0.17,0.46,side*1.21)],[0.012,0.009,0.002],sides: 6)
                }
            }}
        } else if flying {
            for side: Float in [-1,1] {
                let path = UIBezierPath(); path.move(to: CGPoint(x: -0.7,y: 0))
                path.addQuadCurve(to: CGPoint(x: 0.2,y: 2.0),controlPoint: CGPoint(x: -0.8,y: 1.3))
                path.addLine(to: CGPoint(x: 0.78,y: 0.05)); path.close()
                let wing = shape(SCNShape(path: path,extrusionDepth: 0.07),skin,SCNVector3(0,1.03,0),in: body)
                wing.eulerAngles.x = side*Float.pi/2; wing.scale.y = side
                tube(body,cream,[SIMD3(0.78,1.08,0),SIMD3(0.4,1.1,side),SIMD3(0.2,1.03,side*2)],[0.08,0.055,0.012])
            }
        } else {
            for x: Float in rex ? [-0.28] : [-0.70,0.69] { for side: Float in [-1,1] {
                ball(body,skin,SCNVector3(x,0.47,side*0.45),SCNVector3(0.30,rex ? 0.56 : 0.43,0.27))
                ball(body,skin,SCNVector3(x+0.09,0.15,side*0.45),SCNVector3(0.39,0.18,0.31))
                for toe in 0..<3 {
                    ball(body,cream,SCNVector3(x+0.36,0.17,side*0.45+Float(toe-1)*0.13),SCNVector3(0.07,0.065,0.055))
                }
            }}
            if rex { for side: Float in [-1,1] {
                tube(body,skin,[SIMD3(0.48,1.25,side*0.4),SIMD3(0.72,1.1,side*0.58),SIMD3(0.92,1.22,side*0.6)],[0.15,0.10,0.06])
            }}
        }
        let head = SCNNode(); head.name = "head"; body.addChildNode(head)
        var face = SIMD3<Float>(1.02,1.1,0)
        if [2,3,6].contains(kind) {
            let height: Float = kind == 2 ? 2.55 : kind == 3 ? 1.95 : 2.15
            tube(head,skin,[SIMD3(0.55,0.96,0),SIMD3(0.86,1.25,0),SIMD3(0.83,1.75,0),SIMD3(0.96,height-0.2,0),SIMD3(1.22,height,0)],[0.43,0.32,0.25,0.23,0.26])
            face = SIMD3(1.28,height,0)
        } else if rex { face = SIMD3(0.66,2.05,0) }
        let headSize: Float = rex ? 0.69 : 0.47
        ball(head,skin,SCNVector3(face),SCNVector3(headSize,headSize*0.77,headSize*0.85))
        ball(head,skin,SCNVector3(face+SIMD3(headSize*0.62,-0.11,0)),SCNVector3(headSize*0.78,headSize*0.5,headSize*0.79))
        ball(head,cream,SCNVector3(face+SIMD3(headSize*0.53,-headSize*0.42,0)),SCNVector3(headSize*0.77,headSize*0.19,headSize*0.74))
        eyes(head,at: face+SIMD3(0.08,headSize*0.26,0),width: headSize*0.76,size: rex ? 0.19 : 0.16)
        for side: Float in [-1,1] {
            ball(head,ink,SCNVector3(face+SIMD3(headSize*1.16,0.05,side*headSize*0.36)),SCNVector3(0.035,0.028,0.026))
            // Raised eyelids, a curved smile and tiny cheek scales retain their
            // silhouette when the child comes close to inspect a creature.
            tube(head,skin.darker,[face+SIMD3(-0.07,headSize*0.56,side*headSize*0.77),face+SIMD3(0.08,headSize*0.65,side*headSize*0.83),face+SIMD3(0.22,headSize*0.51,side*headSize*0.81)],[0.035,0.045,0.014],sides: 8)
            tube(head,skin.darker,[face+SIMD3(headSize*1.2,-headSize*0.2,side*headSize*0.49),face+SIMD3(headSize*0.7,-headSize*0.29,side*headSize*0.75),face+SIMD3(headSize*0.28,-headSize*0.15,side*headSize*0.82)],[0.015,0.018,0.004],sides: 8)
            for j in 0..<3 {
                ball(head,skin.darker,SCNVector3(face+SIMD3(-0.12+Float(j)*0.085,-0.06-Float(j%2)*0.05,side*headSize*0.88)),SCNVector3(0.032,0.028,0.012))
            }
        }
        let tail = SCNNode(); tail.name = "tail"; body.addChildNode(tail)
        tube(tail,skin,[SIMD3(-0.78,0.92,0),SIMD3(-1.25,0.77,0),SIMD3(-1.75,0.77,0.18),SIMD3(-2.14,0.98,0.31),SIMD3(-2.4,1.18,0.34)],[0.38,0.29,0.18,0.09,0.01])
        if kind == 1 {
            let p = UIBezierPath(); p.move(to: CGPoint(x: -0.94,y: 1.22))
            p.addCurve(to: CGPoint(x: 0.79,y: 1.28),controlPoint1: CGPoint(x: -1.05,y: 3.13),controlPoint2: CGPoint(x: 0.57,y: 2.88)); p.close()
            let sail = shape(SCNShape(path: p,extrusionDepth: 0.13),color(0xEEB969),SCNVector3(0,0,-0.065),in: body)
            (sail.geometry as? SCNShape)?.chamferRadius = 0.05
            for i in 0..<8 {
                let x = Float(i)*0.20-0.7, top: Float = 2.48-abs(x+0.16)*0.74
                for side: Float in [-1,1] {
                    tube(body,color(0xD69A57),[SIMD3(x,1.32,side*0.078),SIMD3(x*0.94,top-0.22,side*0.08),SIMD3(x*0.9,top,side*0.073)],[0.035,0.024,0.012],sides: 6)
                }
            }
        }
        if kind == 4 || kind == 11 {
            for i in 0..<6 {
                let x = Float(i)*0.30-0.88
                let plate = shape(SCNCone(topRadius: 0.08,bottomRadius: 0.29,height: CGFloat(0.6+0.25*cos(x))),color(kind == 4 ? 0xEEB285 : 0x80CEC4),SCNVector3(x,1.65,0),scale: SCNVector3(1,1,0.44),in: body)
                (plate.geometry as? SCNCone)?.radialSegmentCount = 5
            }
        }
        if kind == 8 {
            let frill = ball(head,skin,SCNVector3(face+SIMD3(-0.31,0.1,0)),SCNVector3(0.19,0.71,0.71))
            frill.eulerAngles.z = 0.2
            for side: Float in [-1,1] {
                tube(head,cream,[face+SIMD3(0.08,0.3,side*0.23),face+SIMD3(0.28,0.77,side*0.27),face+SIMD3(0.62,0.9,side*0.27)],[0.14,0.085,0.005])
            }
            tube(head,cream,[face+SIMD3(0.55,0.08,0),face+SIMD3(0.71,0.4,0)],[0.1,0.003])
        }
        if kind == 9 {
            ball(body,color(0x617C4A),SCNVector3(-0.16,1.16,0),SCNVector3(1.0,0.66,0.69))
            for i in 0..<5 {
                let x = Float(i-2)*0.32
                ball(body,color(0x8EA66A),SCNVector3(x-0.16,1.78-abs(x)*0.26,0),SCNVector3(0.21,0.075,0.3))
                for side: Float in [-1,1] {
                    ball(body,color(0x8EA66A),SCNVector3(x-0.16,1.52-abs(x)*0.17,side*0.51),SCNVector3(0.20,0.11,0.16))
                }
            }
            for side: Float in [-1,1] {
                tube(head,cream,[face+SIMD3(-0.12,0.14,side*0.32),face+SIMD3(-0.32,0.31,side*0.64),face+SIMD3(-0.58,0.48,side*0.78)],[0.14,0.09,0.005])
            }
        }
        if kind == 6 {
            tube(head,color(0xDDA66A),[face+SIMD3(-0.13,0.25,0),face+SIMD3(-0.43,0.61,0),face+SIMD3(-0.86,0.59,0)],[0.18,0.14,0.03])
        }
        if kind == 5 {
            tube(head,cream,[face+SIMD3(0.24,0,0),face+SIMD3(1.06,-0.18,0)],[0.25,0.003])
        }
        if !flying && kind != 9 {
            let details = SCNNode()
            let bodyWidth: Float = rex ? 0.80 : 1.13
            let bodyHeight: Float = rex ? 1.05 : 0.65
            for side: Float in [-1,1] { for row in 0..<3 { for column in 0..<7 {
                let x = Float(column-3)*0.23
                let y = Float(row)*0.16+0.09
                let z = sqrt(max(0.01,1-pow(x/bodyWidth,2)-pow(y/bodyHeight,2)))*0.60
                let size = Float(0.038)+Float((column+row)%3)*0.012
                ball(details,row == 2 ? cream : skin.darker,SCNVector3(x,0.92+y,side*(z+0.003)),SCNVector3(size*1.3,size,0.014))
            }}}
            body.addChildNode(details.flattenedClone())
            if swimmer || kind == 2 {
                for i in 0..<8 {
                    let x = -0.82+Float(i)*0.22
                    ball(body,skin.darker,SCNVector3(x,1.51-abs(x)*0.19,0),SCNVector3(0.12,0.085,0.10))
                }
            }
        }
        root.eulerAngles.y = -0.12 + Float(kind%3)*0.12
        return root
    }

    /// Change the material, preserving relief and the species silhouette.
    /// A locked creature is still tappable and explains how to discover it.
    static func setLocked(_ root: SCNNode, locked: Bool) {
        root.enumerateChildNodes { node, _ in
            for material in node.geometry?.materials ?? [] {
                material.shaderModifiers = locked ? [.surface: """
                    float shade = dot(_surface.diffuse.rgb, float3(0.2126, 0.7152, 0.0722));
                    _surface.diffuse.rgb = float3(0.40 + shade * 0.34, 0.43 + shade * 0.34, 0.45 + shade * 0.34);
                    """] : nil
            }
        }
    }

    private static func eyes(_ parent: SCNNode, at point: SIMD3<Float>, width: Float, size: Float) {
        for side: Float in [-1,1] {
            ball(parent,.white,SCNVector3(point+SIMD3(0,0,side*width)),SCNVector3(size,size*1.1,size*0.58))
            ball(parent,ink,SCNVector3(point+SIMD3(size*0.3,0,side*(width+size*0.47))),SCNVector3(size*0.52,size*0.65,size*0.24))
            ball(parent,.white,SCNVector3(point+SIMD3(size*0.13,size*0.34,side*(width+size*0.67))),SCNVector3(size*0.2,size*0.2,size*0.09))
        }
    }

    static func animate(_ root: SCNNode, phase: Int, reduced: Bool) {
        root.enumerateChildNodes { node, _ in
            node.removeAllActions()
            if node.name == "breath" { node.scale = SCNVector3(1,1,1) }
            if node.name == "head" || node.name == "tail" { node.eulerAngles = SCNVector3Zero }
        }
        guard !reduced else { return }
        let duration = 1.6+Double(phase%4)*0.23
        func loop(_ node: SCNNode?, _ a: SCNAction, _ b: SCNAction) {
            a.timingMode = .easeInEaseOut; b.timingMode = .easeInEaseOut
            node?.runAction(.sequence([.wait(duration: Double(phase)*0.19),.repeatForever(.sequence([a,b]))]))
        }
        loop(root.childNode(withName: "breath",recursively: true),.scale(to: 1.025,duration: duration),.scale(to: 1,duration: duration))
        loop(root.childNode(withName: "head",recursively: true),.rotateTo(x: 0,y: 0.08,z: 0.025,duration: duration),.rotateTo(x: 0,y: -0.07,z: -0.02,duration: duration))
        loop(root.childNode(withName: "tail",recursively: true),.rotateTo(x: 0,y: 0.12,z: 0,duration: duration*0.85),.rotateTo(x: 0,y: -0.12,z: 0,duration: duration*0.85))
    }
}

private extension UIColor {
    var darker: UIColor {
        var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
        getRed(&r,green: &g,blue: &b,alpha: &a)
        return UIColor(red: r*0.75,green: g*0.78,blue: b*0.8,alpha: a)
    }
}
