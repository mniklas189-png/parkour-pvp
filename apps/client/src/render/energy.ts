import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The only shared pieces with the other viewmodels are the animated hands.
export function energyModel(id: 'helix' | 'quasar', hands?: T.Group) {
  const long = id === 'helix';
  const root = new T.Group();
  function group(parent: T.Group, name: string, y = 0, z = 0) {
    const obj = new T.Group();
    obj.name = name;
    obj.position.set(0, y, z);
    parent.add(obj);
    return obj;
  }
  const body = group(root, 'body');
  const mag = group(hands ? root : body, 'mag', -.026, long ? -.108 : .008);
  const coil = group(body, 'reactor', long ? .028 : .019, long ? -.426 : -.134);
  const material = (name: string, color: number) => new T.MeshStandardMaterial({name, color, metalness: .36, roughness: .34});
  const shell = material('OffWhite', long ? 0xeff8ff : 0x603997);
  const inset = material('PolymerDark', 0x172039);
  const trim = material('Accent', long ? 0x007e89 : 0xffb145);
  const light = new T.MeshBasicMaterial({ color: long ? 0x40ffed : 0xff63ec, toneMapped: false });
  const hot = new T.MeshBasicMaterial({ color: long ? 0xd7ffff : 0xffe6ff, toneMapped: false });
  function mesh(parent: T.Group, geometry: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
    const m = new T.Mesh(geometry, mat);
    m.position.set(x,y,z);
    parent.add(m);
    return m;
  }
  function panel(mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number, parent = body) {
    return mesh(parent, new RoundedBoxGeometry(w,h,d,1,.006), mat,x,y,z);
  }
  function ring(parent: T.Group, mat: T.Material, r: number, tube: number, y = 0, z = 0, sides = 12) {
    return mesh(parent, new T.TorusGeometry(r,tube,6,sides),mat,0,y,z);
  }
  if (hands) for (const n of ['arm_r','arm_l']) {
    const arm = hands.getObjectByName(n);
    if (arm) root.add(arm.clone(true));
  }
  group(root, 'sight', long ? .094 : .076, .034);
  group(root, 'reticle', long ? .094 : .076, -.15);
  group(root, 'muzzle', long ? .028 : .019, long ? -.604 : -.223);
  panel(inset,.038,.129,.054,0,-.053,.008).rotation.x = -.19;
  panel(inset,.04,.109,.05,0,-.05,0,mag);
  panel(trim,.047,.018,.059,0,-.104,0,mag);
  panel(light,.042,.006,.052,0,-.09,0,mag);
  if (long) {
    panel(inset,.062,.074,.48,0,.019,-.05);
    panel(shell,.072,.062,.232,0,.031,-.055);
    panel(trim,.067,.046,.115,0,.031,.13).rotation.x = .18;
    panel(inset,.078,.099,.037,0,.009,.19);
    panel(shell,.063,.033,.358,0,-.022,-.34);
    panel(inset,.069,.024,.16,0,-.039,-.24);
    ring(body,inset,.022,.005,.094,-.032,8);
    ring(body,light,.021,.0015,.094,-.027,8);
    for (const side of [-1,1]) {
      panel(trim,.009,.045,.112,side*.034,.024,-.115).rotation.x = -.12;
      for(let j=0;j<4;j++) panel(light,.006,.024,.008,side*.038,.026,-.09-j*.017).rotation.x = .4;
      panel(inset,.008,.021,.123,side*.033,.028,.018);
      panel(light,.009,.005,.093,side*.034,.028,.02);
      const points = Array.from({length: 55}, (_,j) => {
        const a = j * Math.PI / 12;
        return new T.Vector3(side*.025*Math.cos(a),side*.025*Math.sin(a),.128-j*.0048);
      });
      mesh(coil,new T.TubeGeometry(new T.CatmullRomCurve3(points),64,.005,7),side > 0 ? hot : light,0,0,0);
    }
    panel(light,.007,.007,.26,0,0,0,coil);
    for(const z of [-.297,-.558]) {
      panel(inset,.085,.081,.05,0,.026,z);
      ring(body,trim,.04,.009,.028,z,8);
      ring(body,light,.038,.004,.028,z+.016,8);
    }
    ring(body,shell,.028,.011,.028,-.59,8);
  } else {
    panel(inset,.061,.061,.155,0,.013,.002);
    panel(shell,.071,.047,.132,0,.031,.005);
    panel(trim,.053,.019,.099,0,.05,.009);
    panel(inset,.058,.053,.039,0,.019,.075);
    for(const side of [-1,1]) {
      panel(light,.005,.031,.008,side*.019,.022,.095);
      panel(trim,.007,.037,.051,side*.036,.02,.014).rotation.x = -.34;
      panel(inset,.008,.015,.025,side*.037,.023,.013);
      panel(light,.009,.008,.016,side*.038,.023,.012);
      panel(shell,.042,.025,.146,0,.019+side*.047,-.117).rotation.x = side*.07;
      panel(light,.043,.005,.105,0,.019+side*.046,-.139).rotation.x = side*.07;
    }
    mesh(coil,new T.IcosahedronGeometry(.029,0),light,0,0,0);
    mesh(coil,new T.OctahedronGeometry(.034),hot,0,0,0);
    ring(coil,trim,.042,.004).rotation.x = .96;
    ring(coil,hot,.039,.002).rotation.y = -1.2;
    ring(body,inset,.037,.013,.019,-.197,6);
    ring(body,light,.034,.004,.019,-.21,6);
  }
  return root;
}
