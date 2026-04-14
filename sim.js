(() => {
    const canvas = document.getElementById('mall-canvas');
    const ctx = canvas.getContext('2d');
    const statsEl = document.getElementById('stats');
    const btnStart = document.getElementById('btn-start');
    const btnReset = document.getElementById('btn-reset');
    const toggleLabels = document.getElementById('toggle-labels');
    const crowdSlider = document.getElementById('crowd-slider');
    const crowdValueEl = document.getElementById('crowd-value');
    const speedSlider = document.getElementById('speed-slider');
    const speedValueEl = document.getElementById('speed-value');
    const btnMethodology = document.getElementById('btn-methodology');
    const methodologyOverlay = document.getElementById('methodology-overlay');
    const btnCloseMethodology = document.getElementById('btn-close-methodology');

    // --- METHODOLOGY MODAL ---
    btnMethodology.addEventListener('click', () => {
        methodologyOverlay.classList.add('visible');
    });
    btnCloseMethodology.addEventListener('click', () => {
        methodologyOverlay.classList.remove('visible');
    });
    methodologyOverlay.addEventListener('click', (e) => {
        if (e.target === methodologyOverlay) {
            methodologyOverlay.classList.remove('visible');
        }
    });

    // --- CONFIG ---
    let TOTAL = 200;
    let SPEED_MULT = 3;
    const MALE_RATIO = 0.5;

    const MALE_OFFENDED = 0.14;
    const MALE_ATTRACTED = 0.25;
    const MALE_ATTRACTED_ONLY = MALE_ATTRACTED - MALE_OFFENDED;

    const FEMALE_OFFENDED = 0.02;
    const FEMALE_ATTRACTED = 0.04;
    const FEMALE_ATTRACTED_ONLY = FEMALE_ATTRACTED - FEMALE_OFFENDED;

    const COLORS = {
        normal: '#4a90d9',
        attracted: '#f0c040',
        offended: '#e04040',
    };

    const BASE_PERSON_SIZE = 6;
    const YOU_RADIUS = 12;

    let W, H;
    let people = [];
    let running = false;
    let animId = null;
    let youPulse = 0;
    let totalWalkedPast = 0;

    // --- Exact quota tracking ---
    let quota = {
        male: { offended: 0, attracted: 0, normal: 0 },
        female: { offended: 0, attracted: 0, normal: 0 },
    };
    let current = {
        male: { offended: 0, attracted: 0, normal: 0 },
        female: { offended: 0, attracted: 0, normal: 0 },
    };

    // --- SPATIAL GRID ---
    let gridCellSize = 30;
    let gridCols = 1;
    let gridRows = 1;
    let grid = [];

    function buildGrid() {
        gridCellSize = Math.max(getPersonSize() * 5, 25);
        gridCols = Math.ceil(W / gridCellSize) + 1;
        gridRows = Math.ceil(H / gridCellSize) + 1;
        grid = new Array(gridCols * gridRows);
        for (let i = 0; i < grid.length; i++) grid[i] = [];
        for (let i = 0; i < people.length; i++) {
            const p = people[i];
            const col = Math.floor(p.x / gridCellSize);
            const row = Math.floor(p.y / gridCellSize);
            if (col >= 0 && col < gridCols && row >= 0 && row < gridRows) {
                grid[row * gridCols + col].push(i);
            }
        }
    }

    function getNeighborIndices(x, y, radius) {
        const result = [];
        const minCol = Math.max(0, Math.floor((x - radius) / gridCellSize));
        const maxCol = Math.min(gridCols - 1, Math.floor((x + radius) / gridCellSize));
        const minRow = Math.max(0, Math.floor((y - radius) / gridCellSize));
        const maxRow = Math.min(gridRows - 1, Math.floor((y + radius) / gridCellSize));
        for (let r = minRow; r <= maxRow; r++) {
            for (let c = minCol; c <= maxCol; c++) {
                const cell = grid[r * gridCols + c];
                for (let k = 0; k < cell.length; k++) {
                    result.push(cell[k]);
                }
            }
        }
        return result;
    }

    // --- QUOTA ---
    function recalcQuota() {
        const maleCount = Math.round(TOTAL * MALE_RATIO);
        const femaleCount = TOTAL - maleCount;
        quota.male.offended = Math.round(maleCount * MALE_OFFENDED);
        quota.male.attracted = Math.round(maleCount * MALE_ATTRACTED_ONLY);
        quota.male.normal = maleCount - quota.male.offended - quota.male.attracted;
        quota.female.offended = Math.round(femaleCount * FEMALE_OFFENDED);
        quota.female.attracted = Math.round(femaleCount * FEMALE_ATTRACTED_ONLY);
        quota.female.normal = femaleCount - quota.female.offended - quota.female.attracted;
    }

    function recountCurrent() {
        current.male.offended = 0; current.male.attracted = 0; current.male.normal = 0;
        current.female.offended = 0; current.female.attracted = 0; current.female.normal = 0;
        for (const p of people) {
            current[p.gender][p.category]++;
        }
    }

    function assignCategoryByQuota(gender) {
        const q = quota[gender];
        const c = current[gender];
        const defOff = q.offended - c.offended;
        const defAtt = q.attracted - c.attracted;
        const defNorm = q.normal - c.normal;
        if (defOff > 0 && defOff >= defAtt && defOff >= defNorm) return 'offended';
        if (defAtt > 0 && defAtt >= defOff && defAtt >= defNorm) return 'attracted';
        return 'normal';
    }

    function pickGenderByQuota() {
        const maleQ = quota.male.offended + quota.male.attracted + quota.male.normal;
        const femaleQ = quota.female.offended + quota.female.attracted + quota.female.normal;
        const maleC = current.male.offended + current.male.attracted + current.male.normal;
        const femaleC = current.female.offended + current.female.attracted + current.female.normal;
        const maleDef = maleQ - maleC;
        const femaleDef = femaleQ - femaleC;
        if (maleDef > femaleDef) return 'male';
        if (femaleDef > maleDef) return 'female';
        return Math.random() < MALE_RATIO ? 'male' : 'female';
    }

    // --- HELPERS ---
    function getPersonSize() {
        if (TOTAL <= 200) return BASE_PERSON_SIZE;
        if (TOTAL <= 500) return 5;
        return 3.5;
    }

    function getBaseSpeed() {
        return 0.38 * SPEED_MULT;
    }

    function getPersonSpeed() {
        return getBaseSpeed() * (0.5 + Math.random() * 1.0);
    }

    function resize() {
        const dpr = window.devicePixelRatio || 1;
        const cssW = Math.min(620, window.innerWidth - 300);
        const cssH = 500;
        canvas.style.width = cssW + 'px';
        canvas.style.height = cssH + 'px';
        canvas.width = cssW * dpr;
        canvas.height = cssH * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        W = cssW;
        H = cssH;
    }

    function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    }

    // --- PERSON CREATION ---
    // Each person picks a random waypoint to walk toward. When they reach it, they pick a new one.
    // This creates natural criss-crossing movement across the whole canvas.
    function randomWaypoint() {
        // Waypoints can be anywhere on canvas, with some padding
        const pad = 20;
        return {
            wx: pad + Math.random() * (W - pad * 2),
            wy: pad + Math.random() * (H - pad * 2),
        };
    }

    function makePerson(gender, category, x, y) {
        const speed = getPersonSpeed();
        const wp = randomWaypoint();
        const dx = wp.wx - x;
        const dy = wp.wy - y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;

        return {
            x, y,
            vx: (dx / dist) * speed,
            vy: (dy / dist) * speed,
            speed,
            wpX: wp.wx,
            wpY: wp.wy,
            gender,
            category,
            // Occasionally people stop briefly (random pause timer)
            pauseTimer: 0,
            // Track if this person has walked near YOU
            passedYou: false,
        };
    }

    function createPeople() {
        people = [];
        totalWalkedPast = 0;
        recalcQuota();

        const maleRoster = [];
        for (let i = 0; i < quota.male.offended; i++) maleRoster.push('offended');
        for (let i = 0; i < quota.male.attracted; i++) maleRoster.push('attracted');
        for (let i = 0; i < quota.male.normal; i++) maleRoster.push('normal');
        shuffle(maleRoster);

        const femaleRoster = [];
        for (let i = 0; i < quota.female.offended; i++) femaleRoster.push('offended');
        for (let i = 0; i < quota.female.attracted; i++) femaleRoster.push('attracted');
        for (let i = 0; i < quota.female.normal; i++) femaleRoster.push('normal');
        shuffle(femaleRoster);

        const ps = getPersonSize();
        // Scatter everyone across the canvas
        for (let i = 0; i < maleRoster.length; i++) {
            const x = ps + Math.random() * (W - ps * 2);
            const y = ps + Math.random() * (H - ps * 2);
            people.push(makePerson('male', maleRoster[i], x, y));
        }
        for (let i = 0; i < femaleRoster.length; i++) {
            const x = ps + Math.random() * (W - ps * 2);
            const y = ps + Math.random() * (H - ps * 2);
            people.push(makePerson('female', femaleRoster[i], x, y));
        }
        shuffle(people);
        recountCurrent();
    }

    // --- STATS ---
    function updateStats() {
        const counts = {
            normal: current.male.normal + current.female.normal,
            attracted: current.male.attracted + current.female.attracted,
            offended: current.male.offended + current.female.offended,
        };
        const maleTotal = current.male.normal + current.male.attracted + current.male.offended;
        const femaleTotal = current.female.normal + current.female.attracted + current.female.offended;
        const maleRisk = current.male.attracted + current.male.offended;
        const femaleRisk = current.female.attracted + current.female.offended;
        const malePct = maleTotal > 0 ? Math.round((maleRisk / maleTotal) * 100) : 0;
        const femalePct = femaleTotal > 0 ? Math.round((femaleRisk / femaleTotal) * 100) : 0;

        statsEl.innerHTML = `
            <div class="stat-line"><span style="color:${COLORS.normal}">● No known risk:</span><span>${counts.normal}</span></div>
            <div class="stat-line"><span style="color:${COLORS.attracted}">● Attracted (no offense):</span><span>${counts.attracted}</span></div>
            <div class="stat-line"><span style="color:${COLORS.offended}">● Has offended:</span><span>${counts.offended}</span></div>
            <hr style="border-color:#333;margin:6px 0">
            <div class="stat-line"><span>▪ Male attracted+off:</span><span>${maleRisk} / ${maleTotal} (${malePct}%)</span></div>
            <div class="stat-line"><span>● Female attracted+off:</span><span>${femaleRisk} / ${femaleTotal} (${femalePct}%)</span></div>
            <hr style="border-color:#333;margin:6px 0">
            <div class="stat-line"><span>On screen:</span><span>${people.length}</span></div>
            <div class="stat-line"><span>Walked near you:</span><span>${totalWalkedPast}</span></div>
        `;
    }

    // --- PHYSICS ---
    // Simple and natural: walk toward waypoint, bounce off walls, bump off each other

    function step() {
        const ps = getPersonSize();
        const cx = W / 2;
        const cy = H / 2;
        const youR = YOU_RADIUS + ps + 4;

        buildGrid();

        for (let i = 0; i < people.length; i++) {
            const p = people[i];

            // --- Pause behavior (some people stop for a moment) ---
            if (p.pauseTimer > 0) {
                p.pauseTimer--;
                continue;
            }

            // --- Check if reached waypoint ---
            const dxW = p.wpX - p.x;
            const dyW = p.wpY - p.y;
            const distToWP = Math.sqrt(dxW * dxW + dyW * dyW);

            if (distToWP < ps * 3) {
                // Pick a new waypoint
                const wp = randomWaypoint();
                p.wpX = wp.wx;
                p.wpY = wp.wy;

                // Small chance to pause briefly
                if (Math.random() < 0.15) {
                    p.pauseTimer = 30 + Math.floor(Math.random() * 90);
                }
            }

            // --- Steer gently toward waypoint ---
            const dxG = p.wpX - p.x;
            const dyG = p.wpY - p.y;
            const distG = Math.sqrt(dxG * dxG + dyG * dyG) || 1;
            const goalAngle = Math.atan2(dyG, dxG);
            const curAngle = Math.atan2(p.vy, p.vx);

            let angleDiff = goalAngle - curAngle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

            // Gentle random wander + steer toward goal
            const wander = (Math.random() - 0.5) * 0.08;
            const newAngle = curAngle + angleDiff * 0.06 + wander;

            p.vx = Math.cos(newAngle) * p.speed;
            p.vy = Math.sin(newAngle) * p.speed;

            // --- Soft crowd avoidance (nudge, don't flee) ---
            const avoidR = ps * 3.5;
            const neighbors = getNeighborIndices(p.x, p.y, avoidR);
            let nudgeX = 0, nudgeY = 0;

            for (let k = 0; k < neighbors.length; k++) {
                const j = neighbors[k];
                if (j === i) continue;
                const other = people[j];
                const ddx = p.x - other.x;
                const ddy = p.y - other.y;
                const dd = Math.sqrt(ddx * ddx + ddy * ddy);
                if (dd < avoidR && dd > 0.1) {
                    const strength = (avoidR - dd) / avoidR;
                    nudgeX += (ddx / dd) * strength * 0.15;
                    nudgeY += (ddy / dd) * strength * 0.15;
                }
            }

            p.vx += nudgeX;
            p.vy += nudgeY;

            // Re-normalize speed
            const spd = Math.sqrt(p.vx * p.vx + p.vy * p.vy);
            if (spd > 0.01) {
                p.vx = (p.vx / spd) * p.speed;
                p.vy = (p.vy / spd) * p.speed;
            }

            // --- Move ---
            p.x += p.vx;
            p.y += p.vy;

            // --- Bounce off walls (stay on canvas) ---
            if (p.x < ps) { p.x = ps; p.vx = Math.abs(p.vx); }
            if (p.x > W - ps) { p.x = W - ps; p.vx = -Math.abs(p.vx); }
            if (p.y < ps) { p.y = ps; p.vy = Math.abs(p.vy); }
            if (p.y > H - ps) { p.y = H - ps; p.vy = -Math.abs(p.vy); }

            // --- Track passing near YOU ---
            const dxY = p.x - cx;
            const dyY = p.y - cy;
            const distY = Math.sqrt(dxY * dxY + dyY * dyY);
            if (distY < youR * 2 && !p.passedYou) {
                p.passedYou = true;
                totalWalkedPast++;
            }
            // Reset once they walk far enough away
            if (distY > youR * 4) {
                p.passedYou = false;
            }
        }

        // --- Hard separation (resolve overlaps) ---
        buildGrid();
        const minDist = ps * 2.2;
        const minDistSq = minDist * minDist;

        for (let iter = 0; iter < 3; iter++) {
            if (iter > 0) buildGrid();
            for (let i = 0; i < people.length; i++) {
                const a = people[i];
                const neighbors = getNeighborIndices(a.x, a.y, minDist);
                for (let k = 0; k < neighbors.length; k++) {
                    const j = neighbors[k];
                    if (j <= i) continue;
                    const b = people[j];
                    const dx = a.x - b.x;
                    const dy = a.y - b.y;
                    const distSq = dx * dx + dy * dy;
                    if (distSq < minDistSq && distSq > 0.001) {
                        const dist = Math.sqrt(distSq);
                        const overlap = (minDist - dist) * 0.5;
                        const nx = dx / dist;
                        const ny = dy / dist;
                        a.x += nx * overlap;
                        a.y += ny * overlap;
                        b.x -= nx * overlap;
                        b.y -= ny * overlap;
                    }
                }
            }
        }

        // --- Keep people on canvas after separation ---
        for (let i = 0; i < people.length; i++) {
            const p = people[i];
            if (p.x < ps) p.x = ps;
            if (p.x > W - ps) p.x = W - ps;
            if (p.y < ps) p.y = ps;
            if (p.y > H - ps) p.y = H - ps;
        }

        youPulse += 0.05;
    }

    // --- DRAW ---
    function drawFloor() {
        ctx.fillStyle = '#1a1a2e';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#222240';
        ctx.lineWidth = 0.5;
        const tile = 30;
        for (let x = 0; x < W; x += tile) {
            ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
        }
        for (let y = 0; y < H; y += tile) {
            ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
        }
    }

    function drawYou() {
        const cx = W / 2;
        const cy = H / 2;
        const pulse = YOU_RADIUS + Math.sin(youPulse) * 2;

        const gradient = ctx.createRadialGradient(cx, cy, 2, cx, cy, pulse + 12);
        gradient.addColorStop(0, 'rgba(255,255,255,0.18)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.beginPath();
        ctx.arc(cx, cy, pulse + 12, 0, Math.PI * 2);
        ctx.fillStyle = gradient;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, pulse, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();

        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('YOU', cx, cy + pulse + 6);
    }

    function drawPeople() {
        const ps = getPersonSize();
        for (const p of people) {
            const color = COLORS[p.category];

            // Dim slightly if paused
            const alpha = p.pauseTimer > 0 ? 0.6 : 1.0;
            ctx.globalAlpha = alpha;

            if (p.gender === 'male') {
                const s = ps * 2;
                ctx.fillStyle = color;
                ctx.fillRect(p.x - ps, p.y - ps, s, s);
                ctx.strokeStyle = 'rgba(255,255,255,0.15)';
                ctx.lineWidth = 0.8;
                ctx.strokeRect(p.x - ps, p.y - ps, s, s);
            } else {
                ctx.beginPath();
                ctx.arc(p.x, p.y, ps, 0, Math.PI * 2);
                ctx.fillStyle = color;
                ctx.fill();
                ctx.strokeStyle = 'rgba(255,255,255,0.15)';
                ctx.lineWidth = 0.8;
                ctx.stroke();
            }
        }
        ctx.globalAlpha = 1;
    }

    function draw() {
        drawFloor();
        drawPeople();
        drawYou();
    }

    function loop() {
        if (!running) return;
        step();
        draw();
        updateStats();
        animId = requestAnimationFrame(loop);
    }

    // --- CONTROLS ---
    crowdSlider.addEventListener('input', () => {
        const newTotal = parseInt(crowdSlider.value, 10);
        crowdValueEl.textContent = newTotal;
        TOTAL = newTotal;
        createPeople();
        draw();
        updateStats();
    });

    speedSlider.addEventListener('input', () => {
        SPEED_MULT = parseFloat(speedSlider.value);
        speedValueEl.textContent = SPEED_MULT + '×';
        for (const p of people) {
            p.speed = getPersonSpeed();
            const curAngle = Math.atan2(p.vy, p.vx);
            p.vx = Math.cos(curAngle) * p.speed;
            p.vy = Math.sin(curAngle) * p.speed;
        }
    });

    btnStart.addEventListener('click', () => {
        if (running) {
            running = false;
            btnStart.textContent = 'Resume';
        } else {
            if (people.length === 0) createPeople();
            running = true;
            btnStart.textContent = 'Pause';
            loop();
        }
    });

    btnReset.addEventListener('click', () => {
        running = false;
        cancelAnimationFrame(animId);
        btnStart.textContent = 'Start Simulation';
        totalWalkedPast = 0;
        createPeople();
        draw();
        updateStats();
    });

    toggleLabels.addEventListener('change', () => {
        document.getElementById('legend').style.display = toggleLabels.checked ? 'block' : 'none';
    });

    // --- INIT ---
    window.addEventListener('resize', () => { resize(); draw(); });
    resize();
    createPeople();
    draw();
    updateStats();
})();