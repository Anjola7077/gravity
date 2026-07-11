          let scene, camera, renderer, controls, world;
          let sphereBody, groundBody;
          let sphereMesh, groundMesh, gridHelper;
          let contactMaterial;
          let sparks = [];
          let clock = new THREE.Clock();

        
          let isPaused = false;
          let camTracking = false;
          
         
          let trackOrigin = new THREE.Vector3(0, 15, 0); 
          let startTime = 0;
          let maxSpeed = 0;
          let maxHeight = 0;
          let activeFlight = false;

          const CFG = {
              radius: 1.2,
              arenaSize: 400,
              colors: {
                  floor: 0x181a1f,
                  grid: 0x383d44,
                  wall: 0x1c1f23,
                  spark: 0xffcc00
              }
          };

          init();
          animate();

          function init() {
              const container = document.getElementById('canvas-container');
              
              // 1. Scene & Camera
              scene = new THREE.Scene();
              scene.background = new THREE.Color(0x0e1014); // Dark industrial background
              scene.fog = new THREE.FogExp2(0x0e1014, 0.008);

              camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1500);
              camera.position.set(0, 30, 80);

              // 2. Renderer
              renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
              renderer.setSize(window.innerWidth, window.innerHeight);
              renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
              renderer.shadowMap.enabled = true;
              renderer.shadowMap.type = THREE.PCFSoftShadowMap;
              container.appendChild(renderer.domElement);

              // 3. Controls
              controls = new THREE.OrbitControls(camera, renderer.domElement);
              controls.enableDamping = true;
              controls.dampingFactor = 0.05;
              controls.maxPolarAngle = Math.PI / 2 + 0.1;
              controls.minDistance = 5;
              controls.maxDistance = 300;

              // 4. Physics Engine
              world = new CANNON.World();
              world.broadphase = new CANNON.SAPBroadphase(world);
              world.gravity.set(0, -9.8, 0);
              world.solver.iterations = 25;

              const physMat = new CANNON.Material();
              contactMaterial = new CANNON.ContactMaterial(physMat, physMat, {
                  friction: 0.3,
                  restitution: 0.75,
                  contactEquationStiffness: 1e8,
                  contactEquationRelaxation: 3
              });
              world.addContactMaterial(contactMaterial);

              // 5. Build Environment
              buildWorld(physMat);
              
              // 6. UI Interaction
              setupUI();

              window.addEventListener('resize', onWindowResize);
          }

          function createWall(x, y, z, width, height, depth, physMat) {
              // Physics Wall
              const wallBody = new CANNON.Body({
                  mass: 0, // Static body
                  shape: new CANNON.Box(new CANNON.Vec3(width / 2, height / 2, depth / 2)),
                  position: new CANNON.Vec3(x, y, z),
                  material: physMat
              });
              world.addBody(wallBody);

              // Visual Wall
              const wallGeo = new THREE.BoxGeometry(width, height, depth);
              const wallMat = new THREE.MeshStandardMaterial({ 
                  color: CFG.colors.wall,
                  roughness: 0.6,
                  metalness: 0.4
              });
              const wallMesh = new THREE.Mesh(wallGeo, wallMat);
              wallMesh.position.set(x, y, z);
              wallMesh.receiveShadow = true;
              wallMesh.castShadow = true;
              scene.add(wallMesh);
          }

          function buildWorld(physMat) {
              // Ground Physics
              groundBody = new CANNON.Body({
                  mass: 0,
                  shape: new CANNON.Plane(),
                  material: physMat
              });
              groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
              world.addBody(groundBody);

              // Ground Visual
              const floorGeo = new THREE.PlaneGeometry(CFG.arenaSize, CFG.arenaSize);
              const floorMat = new THREE.MeshStandardMaterial({ 
                  color: CFG.colors.floor, 
                  roughness: 0.4,
                  metalness: 0.2
              });
              groundMesh = new THREE.Mesh(floorGeo, floorMat);
              groundMesh.rotation.x = -Math.PI / 2;
              groundMesh.receiveShadow = true;
              scene.add(groundMesh);

              // Industrial Grid
              gridHelper = new THREE.GridHelper(CFG.arenaSize, 100, CFG.colors.grid, 0x111111);
              gridHelper.position.y = 0.05;
              scene.add(gridHelper);

              // Boundary Walls to contain the ball
              const wallHeight = 40;
              const wallThickness = 20;
              const halfArena = CFG.arenaSize / 2;
              const yCenter = wallHeight / 2;

              // North Wall
              createWall(0, yCenter, -halfArena - wallThickness/2, CFG.arenaSize + wallThickness*2, wallHeight, wallThickness, physMat);
              // South Wall
              createWall(0, yCenter, halfArena + wallThickness/2, CFG.arenaSize + wallThickness*2, wallHeight, wallThickness, physMat);
              // East Wall
              createWall(halfArena + wallThickness/2, yCenter, 0, wallThickness, wallHeight, CFG.arenaSize, physMat);
              // West Wall
              createWall(-halfArena - wallThickness/2, yCenter, 0, wallThickness, wallHeight, CFG.arenaSize, physMat);

              // The Sphere (Physics)
              sphereBody = new CANNON.Body({
                  mass: 50,
                  shape: new CANNON.Sphere(CFG.radius),
                  position: new CANNON.Vec3(trackOrigin.x, trackOrigin.y, trackOrigin.z),
                  material: physMat,
                  linearDamping: 0.05
              });
              world.addBody(sphereBody);

              // Spark on hard collision (Floor OR Walls)
              sphereBody.addEventListener("collide", (e) => {
                  const vel = Math.abs(e.contact.getImpactVelocityAlongNormal());
                  if (vel > 6) spawnSparks(sphereBody.position, vel);
              });

              // The Sphere (Visual)
              const sphereGeo = new THREE.SphereGeometry(CFG.radius, 64, 64);
              const initColor = document.getElementById('color-sphere').value;
              const sphereMat = new THREE.MeshStandardMaterial({
                  color: initColor,
                  metalness: 0.6,
                  roughness: 0.2
              });
              sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
              sphereMesh.castShadow = true;
              scene.add(sphereMesh);

              // Lighting (Physical/Studio style)
              scene.add(new THREE.AmbientLight(0xffffff, 0.5));
              
              const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
              dirLight.position.set(30, 80, -30);
              dirLight.castShadow = true;
              dirLight.shadow.mapSize.width = 2048;
              dirLight.shadow.mapSize.height = 2048;
              
              // Adjust shadow map to cover the entire arena
              dirLight.shadow.camera.left = -halfArena;
              dirLight.shadow.camera.right = halfArena;
              dirLight.shadow.camera.top = halfArena;
              dirLight.shadow.camera.bottom = -halfArena;
              dirLight.shadow.camera.far = 500;
              scene.add(dirLight);

              const fillLight = new THREE.DirectionalLight(0xaaccff, 0.4);
              fillLight.position.set(-30, 20, 30);
              scene.add(fillLight);
          }

          // --- Visual Effects ---
          function spawnSparks(pos, intensity) {
              const count = Math.min(Math.floor(intensity), 20);
              const sparkGeo = new THREE.BufferGeometry();
              
              for(let i=0; i<count; i++) {
                  const mat = new THREE.LineBasicMaterial({ color: CFG.colors.spark });
                  const line = new THREE.Line(sparkGeo, mat);
                  
                  // Spawn slightly below center so they look like they come from the contact point
                  line.position.copy(pos);
                  line.position.y -= CFG.radius * 0.9; 
                  
                  scene.add(line);
                  sparks.push({
                      mesh: line,
                      vel: new THREE.Vector3((Math.random()-0.5)*15, Math.random()*10+2, (Math.random()-0.5)*15),
                      life: 1.0
                  });
              }
          }

          function updateSparks(dt) {
              for (let i = sparks.length - 1; i >= 0; i--) {
                  const p = sparks[i];
                  p.life -= dt * 2.5;
                  
                  if (p.life <= 0) {
                      scene.remove(p.mesh);
                      p.mesh.material.dispose();
                      sparks.splice(i, 1);
                      continue;
                  }
                  
                  p.vel.y -= 20 * dt; // gravity
                  p.mesh.position.addScaledVector(p.vel, dt);
                  
                  const end = p.vel.clone().multiplyScalar(0.04);
                  p.mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute([0,0,0, -end.x, -end.y, -end.z], 3));
              }
          }

          // --- UI & Interaction Logic ---
          function setupUI() {
              // Prevent orbit controls when clicking UI panels
              document.querySelectorAll('.ui-element, .action-btn, #top-hud, #mobile-toggle').forEach(el => {
                  el.addEventListener('pointerdown', e => e.stopPropagation());
                  el.addEventListener('touchstart', e => e.stopPropagation());
              });

              const bindSlider = (id, lblId, callback) => {
                  const el = document.getElementById(id);
                  const lbl = document.getElementById(lblId);
                  el.addEventListener('input', (e) => {
                      const val = parseFloat(e.target.value);
                      lbl.textContent = val.toFixed(el.step.includes('.') ? el.step.split('.')[1].length : 0);
                      callback(val);
                  });
              };

              // Physics bindings
              bindSlider('sl-grav', 'lbl-grav', v => world.gravity.set(0, -v, 0));
              bindSlider('sl-mass', 'lbl-mass', v => { sphereBody.mass = v; sphereBody.updateMassProperties(); });
              bindSlider('sl-rest', 'lbl-rest', v => contactMaterial.restitution = v);
              bindSlider('sl-fric', 'lbl-fric', v => contactMaterial.friction = v);
              bindSlider('sl-drag', 'lbl-drag', v => sphereBody.linearDamping = v);

              // Appearance bindings
              bindSlider('sl-metal', 'lbl-metal', v => sphereMesh.material.metalness = v);
              bindSlider('sl-rough', 'lbl-rough', v => sphereMesh.material.roughness = v);
              
              document.getElementById('color-sphere').addEventListener('input', (e) => {
                  sphereMesh.material.color = new THREE.Color(e.target.value);
              });

              // --- Action Buttons ---
              
              // DROP: Resets to height directly above current X/Z
              document.getElementById('btn-drop').addEventListener('click', () => {
                  sphereBody.position.set(sphereBody.position.x, 15, sphereBody.position.z);
                  sphereBody.velocity.setZero();
                  sphereBody.angularVelocity.setZero();
                  
                  // Reset tracking origin to new drop spot
                  trackOrigin.copy(sphereBody.position);
                  trackOrigin.y = 0; // Distance calculated along floor plane
                  
                  maxSpeed = 0;
                  maxHeight = 15;
                  activeFlight = true;
                  startTime = Date.now();
                  
                  if (camTracking) resetCameraFocus();
              });

              // LAUNCH: Applies horizontal and slight vertical impulse
              document.getElementById('btn-launch').addEventListener('click', () => {
                  // Determine direction based on camera view to make it intuitive
                  const camDir = camera.getWorldDirection(new THREE.Vector3());
                  camDir.y = 0; // Flat horizontal direction
                  camDir.normalize();

                  const forceMult = 50; // Base force
                  
                  sphereBody.velocity.set(
                      camDir.x * forceMult, 
                      15, // Upwards kick
                      camDir.z * forceMult
                  );

                  // Set origin exactly where launch occurred
                  trackOrigin.copy(sphereBody.position);
                  trackOrigin.y = 0; 

                  maxSpeed = 0;
                  maxHeight = sphereMesh.position.y;
                  activeFlight = true;
                  startTime = Date.now();
              });

              const btnCam = document.getElementById('btn-cam');
              btnCam.addEventListener('click', () => {
                  camTracking = !camTracking;
                  btnCam.classList.toggle('active-toggle', camTracking);
                  if (camTracking) resetCameraFocus();
              });

              const btnPause = document.getElementById('btn-pause');
              btnPause.addEventListener('click', () => {
                  isPaused = !isPaused;
                  btnPause.classList.toggle('active-toggle', isPaused);
                  document.getElementById('icon-pause').innerHTML = isPaused ? 
                      '<polygon points="5 3 19 12 5 21 5 3"></polygon>' : 
                      '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';
              });

              // Mobile Menu
              const mobToggle = document.getElementById('mobile-toggle');
              const ctrlPanel = document.getElementById('controls-panel');
              mobToggle.addEventListener('click', () => {
                  ctrlPanel.classList.toggle('open');
                  mobToggle.classList.toggle('active-toggle');
              });

              // Profiles / Presets
              const presets = {
                  earth: { g: 9.8, rest: 0.75, drag: 0.05, fric: 0.3 },
                  moon:  { g: 1.62, rest: 0.9, drag: 0.0, fric: 0.5 },
                  jupiter: { g: 24.8, rest: 0.4, drag: 0.2, fric: 0.6 },
                  zerog: { g: 0, rest: 1.0, drag: 0.0, fric: 0.1 }
              };

              document.querySelectorAll('.preset-btn').forEach(btn => {
                  btn.addEventListener('click', (e) => {
                      document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active-toggle'));
                      e.target.classList.add('active-toggle');
                      
                      const p = presets[e.target.dataset.preset];
                      
                      world.gravity.set(0, -p.g, 0);
                      contactMaterial.restitution = p.rest;
                      sphereBody.linearDamping = p.drag;
                      contactMaterial.friction = p.fric;

                      const setVal = (id, lbl, val) => {
                          const el = document.getElementById(id);
                          el.value = val;
                          document.getElementById(lbl).textContent = val.toFixed(el.step.includes('.') ? el.step.split('.')[1].length : 0);
                      };
                      setVal('sl-grav', 'lbl-grav', p.g);
                      setVal('sl-rest', 'lbl-rest', p.rest);
                      setVal('sl-drag', 'lbl-drag', p.drag);
                      setVal('sl-fric', 'lbl-fric', p.fric);
                  });
              });
              
              // Set initial Track Origin
              trackOrigin.copy(sphereBody.position);
              trackOrigin.y = 0;
          }

          function resetCameraFocus() {
              const spherePos = sphereMesh.position.clone();
              controls.target.copy(spherePos);
              
              // Position camera behind and above the sphere (relative to current view direction)
              const camDir = camera.getWorldDirection(new THREE.Vector3());
              camDir.normalize();
              
              // Calculate perpendicular direction for better framing
              const right = new THREE.Vector3();
              right.crossVectors(new THREE.Vector3(0, 1, 0), camDir).normalize();
              
              // Position camera at a distance behind the sphere
              const cameraDistance = 40;
              const cameraHeight = 15;
              
              const target = spherePos.clone();
              target.addScaledVector(camDir, -cameraDistance);
              target.y += cameraHeight;
              
              camera.position.copy(target);
          }

          function onWindowResize() {
              camera.aspect = window.innerWidth / window.innerHeight;
              camera.updateProjectionMatrix();
              renderer.setSize(window.innerWidth, window.innerHeight);
          }

          // --- Main Animation Loop ---
          function animate() {
              requestAnimationFrame(animate);
              const dt = clock.getDelta();

              if (!isPaused) {
                  world.step(1/60, dt, 3);
              }

              // Sync visual mesh
              sphereMesh.position.copy(sphereBody.position);
              sphereMesh.quaternion.copy(sphereBody.quaternion);

              // Camera Tracking
              if (camTracking) {
                  const spherePos = sphereMesh.position.clone();
                  controls.target.lerp(spherePos, 0.1);
                  
                  // Position camera behind and above the sphere (relative to current view direction)
                  const camDir = camera.getWorldDirection(new THREE.Vector3());
                  camDir.normalize();
                  
                  const cameraDistance = 40;
                  const cameraHeight = 15;
                  
                  const target = spherePos.clone();
                  target.addScaledVector(camDir, -cameraDistance);
                  target.y += cameraHeight;
                  
                  camera.position.lerp(target, 0.05);
              }
              controls.update();

              updateSparks(dt);
              updateHUD();

              renderer.render(scene, camera);
          }

          function updateHUD() {
              // Velocity
              const currentSpeed = sphereBody.velocity.length() * 3.6;
              if (currentSpeed > maxSpeed) maxSpeed = currentSpeed;
              document.getElementById('val-speed').textContent = Math.round(currentSpeed);

              // Altitude
              const alt = Math.max(0, sphereMesh.position.y - CFG.radius);
              if (alt > maxHeight) maxHeight = alt;
              document.getElementById('val-alt').textContent = alt.toFixed(1);

              // Distance (Horizontal travel from trackOrigin)
              const dx = sphereMesh.position.x - trackOrigin.x;
              const dz = sphereMesh.position.z - trackOrigin.z;
              const dist = Math.sqrt(dx * dx + dz * dz);
              document.getElementById('val-dist').textContent = dist.toFixed(1);

              
              if (activeFlight) {
                  if (currentSpeed > 0.5) {
                      const elapsed = (Date.now() - startTime) / 1000;
                      document.getElementById('val-time').textContent = elapsed.toFixed(1);
                  } else {
                      activeFlight = false; // Stop timer when it settles
                  }
              }
          }
          
