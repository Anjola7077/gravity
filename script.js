let scene, camera, renderer, controls;
        let sphereBody, groundBody, sphereMesh, groundMesh;
        let world, gravityForce = 9.8, currentMass = 100;
        let contactMaterial, sphereMaterial, groundMaterial;
        let trail = [];
        let trailLine;
        const maxTrailLength = 100;
        let simStats = {
            maxHeight: 0,
            startPosition: new CANNON.Vec3(),
            distance: 0,
            maxSpeed: 0,
            startTime: null,
            elapsedTime: 0
        };
        let throwMode = false;
        let throwStrength = 30;
        let timeScale = 1;
        let slowMotionActive = false;

        function initThree() {
            scene = new THREE.Scene();
            camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
            renderer = new THREE.WebGLRenderer({ antialias: true });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            document.body.appendChild(renderer.domElement);

            controls = new THREE.OrbitControls(camera, renderer.domElement);
            controls.enableDamping = true;
            controls.dampingFactor = 0.05;

            enhanceLighting();
            addSkybox();
        }

        function enhanceLighting() {
            scene.remove(scene.getObjectByName('ambientLight'));
            scene.remove(scene.getObjectByName('directionalLight'));
            
            const ambientLight = new THREE.AmbientLight(0x404040, 0.5);
            ambientLight.name = 'ambientLight';
            scene.add(ambientLight);
            
            const dirLight = new THREE.DirectionalLight(0xffffff, 1);
            dirLight.name = 'directionalLight';
            dirLight.position.set(5, 10, 7.5);
            dirLight.castShadow = true;
            dirLight.shadow.mapSize.width = 2048;
            dirLight.shadow.mapSize.height = 2048;
            dirLight.shadow.camera.near = 1;
            dirLight.shadow.camera.far = 50;
            dirLight.shadow.camera.left = -15;
            dirLight.shadow.camera.right = 15;
            dirLight.shadow.camera.top = 15;
            dirLight.shadow.camera.bottom = -15;
            dirLight.shadow.bias = -0.0005;
            scene.add(dirLight);
            
            const fillLight = new THREE.DirectionalLight(0x8888ff, 0.5);
            fillLight.position.set(-5, 8, -7);
            fillLight.name = 'fillLight';
            scene.add(fillLight);
        }

        function addSkybox() {
            const skyboxLoader = new THREE.CubeTextureLoader();
            const skyboxTexture = skyboxLoader.load([
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/px.jpg',
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/nx.jpg',
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/py.jpg',
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/ny.jpg',
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/pz.jpg',
                'https://cdn.jsdelivr.net/npm/three@0.128/examples/textures/cube/skybox/nz.jpg',
            ]);
            scene.background = skyboxTexture;
        }

        function initPhysics() {
            world = new CANNON.World();
            world.gravity.set(0, -gravityForce, 0);
            world.solver.iterations = 10;

            groundMaterial = new CANNON.Material();
            sphereMaterial = new CANNON.Material();
            contactMaterial = new CANNON.ContactMaterial(
                sphereMaterial,
                groundMaterial,
                { friction: 0.3, restitution: 0.6 }
            );
            world.addContactMaterial(contactMaterial);

            groundBody = new CANNON.Body({
                mass: 0,
                shape: new CANNON.Plane(),
                material: groundMaterial
            });
            groundBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
            world.addBody(groundBody);

            sphereBody = new CANNON.Body({
                mass: currentMass,
                position: new CANNON.Vec3(0, 15, 0),
                shape: new CANNON.Sphere(1),
                material: sphereMaterial
            });
            sphereBody.linearDamping = 0.1;
            world.addBody(sphereBody);
        }

        function createObjects() {
            const groundGeometry = new THREE.PlaneGeometry(20, 20);
            const groundMaterial = new THREE.MeshPhongMaterial({ 
                color: 0x444444, 
                side: THREE.DoubleSide 
            });
            groundMesh = new THREE.Mesh(groundGeometry, groundMaterial);
            groundMesh.rotation.x = -Math.PI / 2;
            groundMesh.receiveShadow = true;
            scene.add(groundMesh);

            const gridHelper = new THREE.GridHelper(20, 20, 0x000000, 0x555555);
            scene.add(gridHelper);

            const sphereGeometry = new THREE.SphereGeometry(1, 32, 32);
            const sphereMaterial = new THREE.MeshPhysicalMaterial({
                color: 0xff0000, 
                metalness: 0.3, 
                roughness: 0.4, 
                clearcoat: 0.5,
                emissive: 0x000000
            });
            sphereMesh = new THREE.Mesh(sphereGeometry, sphereMaterial);
            sphereMesh.castShadow = true;
            scene.add(sphereMesh);

            const trailMaterial = new THREE.LineBasicMaterial({ 
                color: 0xff0000,
                transparent: true,
                opacity: 0.7
            });
            const trailGeometry = new THREE.BufferGeometry();
            trailLine = new THREE.Line(trailGeometry, trailMaterial);
            scene.add(trailLine);
        }

function updatePhysics() {
    sphereBody.mass = currentMass;
    sphereBody.updateMassProperties();
    world.gravity.set(0, -gravityForce, 0);
    world.step(1/60 * timeScale);
}

function updateTrail() {
    if (sphereBody.velocity.length() > 0.5) {
        trail.push(new THREE.Vector3().copy(sphereBody.position));
        if (trail.length > maxTrailLength) {
            trail.shift();
        }
        
        const positions = new Float32Array(trail.length * 3);
        for (let i = 0; i < trail.length; i++) {
            positions[i * 3] = trail[i].x;
            positions[i * 3 + 1] = trail[i].y;
            positions[i * 3 + 2] = trail[i].z;
        }
        
        const trailGeometry = new THREE.BufferGeometry();
        trailGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        trailLine.geometry.dispose();
        trailLine.geometry = trailGeometry;
    }
}

function updateEffects() {
    const speed = sphereBody.velocity.length() * 3.6;
    document.getElementById("speedDisplay").textContent = `Speed: ${speed.toFixed(1)} km/h`;
    sphereMesh.material.emissive.setHSL(0, 1, Math.min(speed / 100, 1));
}

function animate() {
    requestAnimationFrame(animate);
    updatePhysics();
    updateTrail();
    updateStats();
    sphereMesh.position.copy(sphereBody.position);
    sphereMesh.quaternion.copy(sphereBody.quaternion);
    controls.update();
    updateEffects();
    renderer.render(scene, camera);
}

function setupUI() {
    const menuToggle = document.getElementById('menuToggle');
    const ui = document.getElementById('ui');
    
    menuToggle.addEventListener('click', () => {
        ui.classList.toggle('active');
    });

    window.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 && 
            !ui.contains(e.target) && 
            !menuToggle.contains(e.target)) {
            ui.classList.remove('active');
        }
    });

    const updateSlider = (id, displayId, callback) => {
        document.getElementById(id).addEventListener("input", (e) => {
            const value = parseFloat(e.target.value);
            document.getElementById(displayId).textContent = value.toFixed(2);
            callback(value);
        });
    };

    updateSlider("mass", "massValue", v => currentMass = v);
    updateSlider("gravity", "gravityValue", v => gravityForce = v);
    updateSlider("friction", "frictionValue", v => contactMaterial.friction = v);
    updateSlider("restitution", "restitutionValue", v => contactMaterial.restitution = v);
    updateSlider("airResistance", "airResistanceValue", v => sphereBody.linearDamping = v);

 const element= document.querySelector("resetBtn");
 addEventListener("click", () => {
        sphereBody.position.set(0, 15, 0);
        sphereBody.velocity.setZero();
        sphereBody.angularVelocity.setZero();
        resetStats();
    });

    document.getElementById("orbitView").addEventListener("click", () => {
        camera.position.set(10, 10, 10);
        controls.enabled = true;
        controls.target.set(0, 0, 0);
    });

    document.getElementById("topView").addEventListener("click", () => {
        camera.position.set(0, 20, 0);
        camera.lookAt(0, 0, 0);
        controls.enabled = false;
    });

    setupThemeToggle();
    setupPresets();
    setupThrowMode();
    setupSlowMotion();
    setupAppearanceControls();
    setupScreenshot();
    setupKeyboardShortcuts();
}

function setupThemeToggle() {
    const themeToggle = document.getElementById('themeToggle');
    const sunIcon = document.querySelector('.sun-icon');
    const moonIcon = document.querySelector('.moon-icon');
    const body = document.body;
    
    if (localStorage.getItem('theme') === 'light') {
        body.classList.add('light-theme');
        sunIcon.style.display = 'none';
        moonIcon.style.display = 'block';
    } else {
        body.classList.add('dark-theme');
    }
    
    themeToggle.addEventListener('click', () => {
        body.classList.toggle('light-theme');
        body.classList.toggle('dark-theme');
        
        sunIcon.style.display = body.classList.contains('light-theme') ? 'none' : 'block';
        moonIcon.style.display = body.classList.contains('light-theme') ? 'block' : 'none';
        
        localStorage.setItem('theme', body.classList.contains('light-theme') ? 'light' : 'dark');
    });
}

function setupPresets() {
    document.getElementById("earthPreset").addEventListener("click", () => {
        document.getElementById("gravity").value = "9.8";
        document.getElementById("gravityValue").textContent = "9.8";
        document.getElementById("friction").value = "0.3";
        document.getElementById("frictionValue").textContent = "0.3";
        document.getElementById("airResistance").value = "0.1";
        document.getElementById("airResistanceValue").textContent = "0.1";
        gravityForce = 9.8;
        contactMaterial.friction = 0.3;
        sphereBody.linearDamping = 0.1;
    });
    
    document.getElementById("moonPreset").addEventListener("click", () => {
        document.getElementById("gravity").value = "1.62";
        document.getElementById("gravityValue").textContent = "1.62";
        document.getElementById("friction").value = "0.5";
        document.getElementById("frictionValue").textContent = "0.5";
        document.getElementById("airResistance").value = "0";
        document.getElementById("airResistanceValue").textContent = "0";
        gravityForce = 1.62;
        contactMaterial.friction = 0.5;
        sphereBody.linearDamping = 0;
    });
    
    document.getElementById("jupiterPreset").addEventListener("click", () => {
        document.getElementById("gravity").value = "24.8";
        document.getElementById("gravityValue").textContent = "24.8";
        document.getElementById("friction").value = "0.3";
        document.getElementById("frictionValue").textContent = "0.3";
        document.getElementById("airResistance").value = "0.2";
        document.getElementById("airResistanceValue").textContent = "0.2";
        gravityForce = 24.8;
        contactMaterial.friction = 0.3;
        sphereBody.linearDamping = 0.2;
    });
    
    document.getElementById("zeroGPreset").addEventListener("click", () => {
        document.getElementById("gravity").value = "0";
        document.getElementById("gravityValue").textContent = "0";
        document.getElementById("friction").value = "0.05";
        document.getElementById("frictionValue").textContent = "0.05";
        document.getElementById("airResistance").value = "0";
        document.getElementById("airResistanceValue").textContent = "0";
        gravityForce = 0;
        contactMaterial.friction = 0.05;
        sphereBody.linearDamping = 0;
    });
}

function setupThrowMode() {
    const throwBtn = document.getElementById('throwMode');
    
    throwBtn.addEventListener('click', () => {
        throwMode = !throwMode;
        throwBtn.textContent = throwMode ? 'Exit Throw Mode' : 'Throw Mode';
        
        if (throwMode) {
            alert('Click and drag to throw the sphere. Release to launch!');
            
            sphereBody.position.set(0, 15, 0);
            sphereBody.velocity.setZero();
            sphereBody.angularVelocity.setZero();
            resetStats();
        }
    });
    
    let isDragging = false;
    let startPos = new THREE.Vector2();
    
    renderer.domElement.addEventListener('mousedown', (event) => {
        if (!throwMode) return;
        
        isDragging = true;
        startPos.x = (event.clientX / window.innerWidth) * 2 - 1;
        startPos.y = -(event.clientY / window.innerHeight) * 2 + 1;
        
        sphereBody.type = CANNON.Body.KINEMATIC;
    });
    
    renderer.domElement.addEventListener('mouseup', (event) => {
        if (!throwMode || !isDragging) return;
        
        const endPos = new THREE.Vector2(
            (event.clientX / window.innerWidth) * 2 - 1,
            -(event.clientY / window.innerHeight) * 2 + 1
        );
        
        const direction = new THREE.Vector2().subVectors(startPos, endPos);
        const strength = Math.min(direction.length() * throwStrength, 100);
        
        const throwVec = new THREE.Vector3(direction.x, 0.5, direction.y).normalize().multiplyScalar(strength);
        
        sphereBody.type = CANNON.Body.DYNAMIC;
        sphereBody.velocity.setZero();
        sphereBody.applyImpulse(
            new CANNON.Vec3(throwVec.x, throwVec.y, throwVec.z),
            new CANNON.Vec3(0, 0, 0)
        );
        
        isDragging = false;
        resetStats();
    });
    
    renderer.domElement.addEventListener('touchstart', (event) => {
        if (!throwMode) return;
        event.preventDefault();
        
        isDragging = true;
        const touch = event.touches[0];
        startPos.x = (touch.clientX / window.innerWidth) * 2 - 1;
        startPos.y = -(touch.clientY / window.innerHeight) * 2 + 1;
        
        sphereBody.type = CANNON.Body.KINEMATIC;
    });
    
    renderer.domElement.addEventListener('touchend', (event) => {
        if (!throwMode || !isDragging) return;
        event.preventDefault();
        
        const touch = event.changedTouches[0];
        const endPos = new THREE.Vector2(
            (touch.clientX / window.innerWidth) * 2 - 1,
            -(touch.clientY / window.innerHeight) * 2 + 1
        );
        
        const direction = new THREE.Vector2().subVectors(startPos, endPos);
        const strength = Math.min(direction.length() * throwStrength, 100);
        
        const throwVec = new THREE.Vector3(direction.x, 0.5, direction.y).normalize().multiplyScalar(strength);
        
        sphereBody.type = CANNON.Body.DYNAMIC;
        sphereBody.velocity.setZero();
        sphereBody.applyImpulse(
            new CANNON.Vec3(throwVec.x, throwVec.y, throwVec.z),
            new CANNON.Vec3(0, 0, 0)
        );
        
        isDragging = false;
        resetStats();
    });
}

function setupSlowMotion() {
    document.getElementById('slowMotionBtn').addEventListener('click', () => {
        slowMotionActive = !slowMotionActive;
        timeScale = slowMotionActive ? 0.2 : 1;
        document.getElementById('slowMotionBtn').textContent = 
            slowMotionActive ? 'Normal Speed' : 'Slow Motion';
    });
}

function setupAppearanceControls() {
    document.getElementById('metalness').addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        document.getElementById('metalnessValue').textContent = value.toFixed(2);
        sphereMesh.material.metalness = value;
    });
    
    document.getElementById('roughness').addEventListener('input', (e) => {
        const value = parseFloat(e.target.value);
        document.getElementById('roughnessValue').textContent = value.toFixed(2);
        sphereMesh.material.roughness = value;
    });
    
    document.getElementById('sphereColor').addEventListener('input', (e) => {
        sphereMesh.material.color.set(e.target.value);
        if (trailLine) trailLine.material.color = new THREE.Color(e.target.value);
    });
}

function setupScreenshot() {
    document.getElementById('screenshotBtn').addEventListener('click', () => {
        const link = document.createElement('a');
        link.download = 'gravity-simulator-screenshot.png';
        
        const ui = document.getElementById('ui');
        const statsPanel = document.getElementById('statsPanel');
        const menuToggle = document.getElementById('menuToggle');
        const themeToggle = document.getElementById('themeToggle');
        
        ui.style.display = 'none';
        statsPanel.style.display = 'none';
        menuToggle.style.display = 'none';
        themeToggle.style.display = 'none';
        
        renderer.render(scene, camera);
        
        link.href = renderer.domElement.toDataURL('image/png');
        
        ui.style.display = '';
        statsPanel.style.display = '';
        menuToggle.style.display = '';
        themeToggle.style.display = '';
        
        link.click();
    });
}

function setupKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
        switch(e.key) {
            case 'r':
            case 'R':
                document.getElementById('resetBtn').click();
                break;
            case 's':
            case 'S':
                document.getElementById('screenshotBtn').click();
                break;
            case 't':
            case 'T':
                document.getElementById('themeToggle').click();
                break;
            case 'm':
            case 'M':
                document.getElementById('slowMotionBtn').click();
                break;
            case '1':
                document.getElementById('earthPreset').click();
                break;
            case '2':
                document.getElementById('moonPreset').click();
                break;
            case '3':
                document.getElementById('jupiterPreset').click();
                break;
            case '0':
                document.getElementById('zeroGPreset').click();
                break;
        }
    });
}

function resetStats() {
    simStats.maxHeight = 0;
    simStats.startPosition = new CANNON.Vec3().copy(sphereBody.position);
    simStats.distance = 0;
    simStats.maxSpeed = 0;
    simStats.startTime = Date.now();
    simStats.elapsedTime = 0;
    
    document.getElementById('maxHeight').textContent = "0";
    document.getElementById('distance').textContent = "0";
    document.getElementById('maxSpeed').textContent = "0";
    document.getElementById('simTime').textContent = "0";
    
    if (trail) trail = [];
}

function updateStats() {
    const height = sphereBody.position.y;
    if (height > simStats.maxHeight) {
        simStats.maxHeight = height;
        document.getElementById('maxHeight').textContent = simStats.maxHeight.toFixed(1);
    }
    
    const horizontalDistance = Math.sqrt(
        Math.pow(sphereBody.position.x - simStats.startPosition.x, 2) +
        Math.pow(sphereBody.position.z - simStats.startPosition.z, 2)
    );
    simStats.distance = horizontalDistance;
    document.getElementById('distance').textContent = simStats.distance.toFixed(1);
    
    const speed = sphereBody.velocity.length() * 3.6;
    if (speed > simStats.maxSpeed) {
        simStats.maxSpeed = speed;
        document.getElementById('maxSpeed').textContent = simStats.maxSpeed.toFixed(1);
    }
    
    if (simStats.startTime) {
        simStats.elapsedTime = (Date.now() - simStats.startTime) / 1000;
        document.getElementById('simTime').textContent = simStats.elapsedTime.toFixed(1);
    }
}

function init() {
    initThree();
    initPhysics();
    createObjects();
    setupUI();
    camera.position.set(10, 10, 10);
    camera.lookAt(0, 5, 0);
    resetStats();
    animate();
}

init();