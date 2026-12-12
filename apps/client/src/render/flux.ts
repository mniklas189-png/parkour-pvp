import * as T from 'three';

// Stylised hard-light shard. The same geometry is used in both camera views.
export function fluxKnife(firstPerson: boolean) {
  const root = new T.Group(), body = new T.Group();
  body.name = 'body';
  root.add(body);
  const dark = new T.MeshStandardMaterial({ color: '#222940', metalness: .32, roughness: .43 });
  const graphite = new T.MeshStandardMaterial({ color: '#454e65', metalness: .48 });
  const panel = new T.MeshStandardMaterial({ name: 'Armor', color: '#fff3df' });
  const glow = (color: string) => new T.MeshBasicMaterial({ color, toneMapped: false, side: T.DoubleSide });
  const ember = glow('#ff4c11'), gold = glow('#ffad38'), core = glow('#fff7c0');
  function add(parent: T.Group, g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  // Facets meet on a bright central ridge.
  const a = [-.027, .087, 0], b = [.023, .087, 0], c = [.026, .254, 0];
  const tip = [-.027, .377, 0], d = [-.036, .168, 0];
  function facet(mat: T.Material, ...pts: number[][]) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pts.flat(), 3));
    add(body, g, mat);
  }
  for (const side of [-1, 1]) {
    const r = [-.006, .1, side * .014], t = [-.004, .243, side * .011];
    facet(ember, a, r, d, d, r, t, d, t, tip);
    facet(gold, b, c, r, r, c, t, c, tip, t);
    facet(core, t, tip, [-.011, .243, side * .011], r, t, [-.011, .243, side * .011]);
  }
  for (const y of [-.085, .074, .1]) {
    add(body, new T.CylinderGeometry(.034, .032, .023, 8), dark, 0, y);
    add(body, new T.CylinderGeometry(.035, .035, .005, 8), ember, 0, y);
  }
  add(body, new T.CylinderGeometry(.018, .021, .16, 8), graphite);
  add(body, new T.BoxGeometry(.091, .019, .042), panel, 0, .068).rotation.z = -.16;
  body.rotation.set(-.76, -.1, .41);
  if (!firstPerson) return root;

  const arm = new T.Group();
  arm.name = 'arm_r';
  root.add(arm);
  const wrist = new T.Group();
  wrist.name = 'bracer';
  wrist.position.set(.03, -.028, .038);
  wrist.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(.37, -.35, 1).normalize());
  arm.add(wrist);
  add(wrist, new T.CylinderGeometry(.07, .042, .42, 10), dark, 0, .21);
  for (const y of [.054, .16, .248]) {
    add(wrist, new T.CylinderGeometry(.058 + y * .065, .049 + y * .065, .077, 9), panel, 0, y);
    add(wrist, new T.CylinderGeometry(.056 + y * .065, .054 + y * .065, .01, 9), ember, 0, y + .02);
  }
  const glove = new T.Group();
  glove.rotation.copy(body.rotation);
  arm.add(glove);
  add(glove, new T.SphereGeometry(1, 12, 8).scale(.047, .067, .055), dark, .027, 0, -.006);
  for (let i = 0; i < 4; i++) {
    const y = .036 - i * .024;
    add(glove, new T.CapsuleGeometry(.015, .048 - i * .003, 3, 8), graphite, -.006, y, .038).rotation.z = 1.57;
    add(glove, new T.BoxGeometry(.026, .016, .012), dark, -.003, y, .051);
  }
  add(glove, new T.CapsuleGeometry(.019, .046, 3, 8), dark, -.027, .027, .055).rotation.z = -.82;
  return root;
}
