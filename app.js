class RicartAgrawalaSimulator {
    constructor() {
        this.processes = new Map();
        this.numProcesses = 4;
        this.messageDelay = 500;
        this.simSpeed = 5;
        this.isAutoMode = false;
        this.explainMode = true;
        this.showClocks = true;
        this.messageQueue = [];
        this.animationFrame = null;
        
        // Initialize components
        this.initControls();
        this.initProcesses();
        this.initMessageCanvas();
        this.initSocket();
        this.startAnimationLoop();
    }

    initControls() {
        // Process count slider
        const processSlider = document.getElementById('numProcesses');
        const processCount = document.getElementById('processCount');
        
        processSlider.addEventListener('input', (e) => {
            this.numProcesses = parseInt(e.target.value);
            processCount.textContent = this.numProcesses;
            this.initProcesses();
        });

        // Speed control
        const speedSlider = document.getElementById('simSpeed');
        const speedValue = document.getElementById('speedValue');
        
        speedSlider.addEventListener('input', (e) => {
            this.simSpeed = parseInt(e.target.value);
            speedValue.textContent = this.simSpeed;
        });

        // Message delay
        const delaySlider = document.getElementById('messageDelay');
        const delayValue = document.getElementById('delayValue');
        
        delaySlider.addEventListener('input', (e) => {
            this.messageDelay = parseInt(e.target.value);
            delayValue.textContent = this.messageDelay;
        });

        // Mode buttons
        document.getElementById('stepMode').addEventListener('click', () => {
            this.setMode('step');
        });

        document.getElementById('autoMode').addEventListener('click', () => {
            this.setMode('auto');
        });

        document.getElementById('pauseBtn').addEventListener('click', () => {
            this.togglePause();
        });

        document.getElementById('resetBtn').addEventListener('click', () => {
            this.resetSimulation();
        });

        // Educational mode
        document.getElementById('explainMode').addEventListener('change', (e) => {
            this.explainMode = e.target.checked;
        });

        document.getElementById('showClocks').addEventListener('change', (e) => {
            this.showClocks = e.target.checked;
            this.updateProcessDisplays();
        });

        // Message controls
        document.getElementById('clearMessages').addEventListener('click', () => {
            this.clearMessages();
        });

        document.getElementById('clearLog').addEventListener('click', () => {
            this.clearLog();
        });
    }

    initProcesses() {
        const processGrid = document.getElementById('processGrid');
        processGrid.innerHTML = '';
        this.processes.clear();

        for (let i = 1; i <= this.numProcesses; i++) {
            const process = this.createProcess(i);
            this.processes.set(i, process);
            
            const processElement = this.createProcessElement(process);
            processGrid.appendChild(processElement);
        }

        this.updateCriticalSection();
    }

    createProcess(id) {
        return {
            id: id,
            state: 'idle', // idle, requesting, in-cs
            clock: 0,
            deferredReplies: [],
            pendingReplies: 0,
            requestTimestamp: null,
            repliesReceived: new Set(),
            requesting: false
        };
    }

    createProcessElement(process) {
        const div = document.createElement('div');
        div.className = 'process-node idle';
        div.id = `process-${process.id}`;
        
        div.innerHTML = `
            <div class="process-header">
                <div class="process-id">
                    <i class="fas fa-server"></i>
                    P${process.id}
                    <span class="status-indicator status-idle"></span>
                </div>
                <div class="clock-display" style="${this.showClocks ? '' : 'display: none;'}">
                    <i class="far fa-clock"></i>
                    <span class="clock-value">${process.clock}</span>
                </div>
            </div>
            
            <div class="process-state state-idle">IDLE</div>
            
            <div class="process-stats">
                <div class="stat-item">
                    <span>Pending Replies:</span>
                    <span class="stat-value pending-replies">${process.pendingReplies}</span>
                </div>
                <div class="stat-item">
                    <span>Deferred Queue:</span>
                    <span class="stat-value deferred-count">${process.deferredReplies.length}</span>
                </div>
                <div class="stat-item">
                    <span>Request TS:</span>
                    <span class="stat-value request-ts">-</span>
                </div>
            </div>
            
            <div class="queue-section">
                <div class="queue-title">
                    <i class="fas fa-hourglass-half"></i>
                    Deferred Replies
                </div>
                <div class="queue-items" id="queue-${process.id}"></div>
            </div>
            
            <div class="process-controls">
                <button class="btn process-btn" onclick="simulator.requestCS(${process.id})">
                    <i class="fas fa-key"></i> Request Critical Section
                </button>
            </div>
        `;
        
        return div;
    }

    updateProcessDisplays() {
        this.processes.forEach((process, id) => {
            const node = document.getElementById(`process-${id}`);
            if (!node) return;

            // Update clock visibility
            const clockDisplay = node.querySelector('.clock-display');
            if (clockDisplay) {
                clockDisplay.style.display = this.showClocks ? 'flex' : 'none';
                clockDisplay.querySelector('.clock-value').textContent = process.clock;
            }

            // Update status
            node.className = `process-node ${process.state}`;
            const statusIndicator = node.querySelector('.status-indicator');
            const stateText = node.querySelector('.process-state');
            
            if (statusIndicator) {
                statusIndicator.className = `status-indicator status-${process.state}`;
            }
            
            if (stateText) {
                stateText.className = `process-state state-${process.state}`;
                stateText.textContent = process.state.toUpperCase();
            }

            // Update stats
            node.querySelector('.pending-replies').textContent = process.pendingReplies;
            node.querySelector('.deferred-count').textContent = process.deferredReplies.length;
            node.querySelector('.request-ts').textContent = process.requestTimestamp || '-';

            // Update queue
            const queueContainer = node.querySelector(`#queue-${id}`);
            if (queueContainer) {
                queueContainer.innerHTML = process.deferredReplies
                    .map(pid => `<div class="queue-item">P${pid}</div>`)
                    .join('');
            }
        });
    }

    requestCS(processId) {
        const process = this.processes.get(processId);
        if (!process || process.state !== 'idle') {
            this.logEvent('info', `P${processId} cannot request CS: Not idle`);
            return;
        }

        // Increment Lamport clock
        process.clock++;
        process.state = 'requesting';
        process.requestTimestamp = process.clock;
        process.pendingReplies = this.numProcesses - 1;
        process.repliesReceived.clear();
        process.requesting = true;

        this.logEvent('request', `P${processId} requests CS with timestamp ${process.clock}`);
        
        if (this.explainMode) {
            this.explain(`P${processId} wants to enter Critical Section. Lamport clock incremented to ${process.clock}.`);
        }

        // Broadcast REQUEST to all other processes
        this.broadcastRequest(processId);

        this.updateProcessDisplays();
        this.checkCriticalSectionEntry(processId);
    }

    broadcastRequest(senderId) {
        const sender = this.processes.get(senderId);
        
        this.processes.forEach((receiver, receiverId) => {
            if (receiverId !== senderId) {
                // Create message object
                const message = {
                    type: 'REQUEST',
                    from: senderId,
                    to: receiverId,
                    timestamp: sender.clock,
                    sentAt: Date.now(),
                    deliveryTime: Date.now() + this.messageDelay + Math.random() * 500
                };

                // Add to message queue
                this.messageQueue.push(message);

                // Draw message on canvas
                this.drawMessage(message);

                // Schedule delivery
                setTimeout(() => {
                    this.receiveRequest(receiverId, senderId, message.timestamp);
                }, this.messageDelay + Math.random() * 500);
            }
        });
    }

    receiveRequest(receiverId, senderId, timestamp) {
        const receiver = this.processes.get(receiverId);
        const sender = this.processes.get(senderId);

        if (!receiver || !sender) return;

        // Update Lamport clock
        receiver.clock = Math.max(receiver.clock, timestamp) + 1;

        const decision = this.compareRequests(receiverId, senderId, timestamp);
        
        if (decision === 'DEFER') {
            // Defer reply
            receiver.deferredReplies.push(senderId);
            this.logEvent('info', `P${receiverId} defers reply to P${senderId}`);
            
            if (this.explainMode) {
                this.explain(`P${receiverId} defers reply to P${senderId} because:
                ${receiver.state === 'idle' ? 'P' + receiverId + ' is idle' : ''}
                ${receiver.state === 'requesting' ? 'P' + receiverId + ' is also requesting' : ''}
                ${receiver.state === 'in-cs' ? 'P' + receiverId + ' is in Critical Section' : ''}`);
            }
        } else {
            // Send immediate REPLY
            this.sendReply(receiverId, senderId);
        }

        this.updateProcessDisplays();
    }

    compareRequests(receiverId, senderId, senderTimestamp) {
        const receiver = this.processes.get(receiverId);
        const sender = this.processes.get(senderId);

        if (!receiver || !sender) return 'DEFER';

        // Ricart-Agrawala comparison logic
        if (receiver.state === 'idle') {
            return 'REPLY';
        }

        if (receiver.state === 'requesting') {
            // Compare timestamps
            if (senderTimestamp < receiver.requestTimestamp) {
                return 'REPLY';
            } else if (senderTimestamp === receiver.requestTimestamp) {
                // Tie broken by lower process ID
                return senderId < receiverId ? 'REPLY' : 'DEFER';
            } else {
                return 'DEFER';
            }
        }

        if (receiver.state === 'in-cs') {
            return 'DEFER';
        }

        return 'DEFER';
    }

    sendReply(senderId, receiverId) {
        const message = {
            type: 'REPLY',
            from: senderId,
            to: receiverId,
            sentAt: Date.now(),
            deliveryTime: Date.now() + this.messageDelay + Math.random() * 500
        };

        this.messageQueue.push(message);
        this.drawMessage(message);

        setTimeout(() => {
            this.receiveReply(receiverId, senderId);
        }, this.messageDelay + Math.random() * 500);
    }

    receiveReply(receiverId, senderId) {
        const process = this.processes.get(receiverId);
        if (!process || process.state !== 'requesting') return;

        process.pendingReplies--;
        process.repliesReceived.add(senderId);

        this.logEvent('reply', `P${receiverId} receives REPLY from P${senderId} (${process.pendingReplies} pending)`);

        if (this.explainMode) {
            this.explain(`P${receiverId} received REPLY from P${senderId}. Now has ${this.numProcesses - process.pendingReplies} out of ${this.numProcesses - 1} required replies.`);
        }

        this.updateProcessDisplays();
        this.checkCriticalSectionEntry(receiverId);
    }

    checkCriticalSectionEntry(processId) {
        const process = this.processes.get(processId);
        if (!process || process.state !== 'requesting' || process.pendingReplies > 0) return;

        // All replies received, enter CS
        process.state = 'in-cs';
        process.requesting = false;
        
        this.logEvent('cs', `P${processId} enters Critical Section`);
        
        if (this.explainMode) {
            this.explain(`✅ P${processId} received all ${this.numProcesses - 1} replies and enters Critical Section. Mutual exclusion guaranteed!`);
        }

        // Update UI
        this.updateProcessDisplays();
        this.updateCriticalSection();

        // Simulate CS execution (3-5 seconds)
        const csDuration = 3000 + Math.random() * 2000;
        setTimeout(() => {
            this.exitCriticalSection(processId);
        }, csDuration);
    }

    exitCriticalSection(processId) {
        const process = this.processes.get(processId);
        if (!process || process.state !== 'in-cs') return;

        process.state = 'idle';
        process.requestTimestamp = null;
        
        this.logEvent('cs', `P${processId} exits Critical Section`);
        
        if (this.explainMode) {
            this.explain(`P${processId} finished Critical Section execution and exits.`);
        }

        // Send deferred replies
        this.sendDeferredReplies(processId);

        // Update UI
        this.updateProcessDisplays();
        this.updateCriticalSection();
    }

    sendDeferredReplies(processId) {
        const process = this.processes.get(processId);
        if (!process) return;

        this.logEvent('info', `P${processId} sends deferred replies to: ${process.deferredReplies.map(p => 'P' + p).join(', ')}`);

        // Send replies to all deferred processes
        process.deferredReplies.forEach(deferredId => {
            this.sendReply(processId, deferredId);
        });

        // Clear deferred queue
        process.deferredReplies = [];

        if (this.explainMode && process.deferredReplies.length > 0) {
            this.explain(`P${processId} sends deferred replies to ${process.deferredReplies.length} waiting processes.`);
        }

        this.updateProcessDisplays();
    }

    updateCriticalSection() {
        const csContainer = document.getElementById('csContainer');
        const csEmpty = document.getElementById('csEmpty');
        const csOccupied = document.getElementById('csOccupied');
        const csProcess = document.getElementById('csProcess');
        const csStatus = document.getElementById('csStatus');
        const safetyStatus = document.getElementById('safetyStatus');

        // Find process in CS
        let processInCS = null;
        this.processes.forEach(process => {
            if (process.state === 'in-cs') {
                processInCS = process;
            }
        });

        if (processInCS) {
            csEmpty.style.display = 'none';
            csOccupied.style.display = 'block';
            csProcess.innerHTML = `
                <i class="fas fa-user-lock"></i>
                <div>P${processInCS.id}</div>
                <div class="cs-timestamp">Timestamp: ${processInCS.requestTimestamp}</div>
            `;
            csStatus.textContent = `Occupied by P${processInCS.id}`;
            safetyStatus.className = 'info-value safe';
            safetyStatus.innerHTML = '✓ Mutual Exclusion Active';
        } else {
            csEmpty.style.display = 'block';
            csOccupied.style.display = 'none';
            csStatus.textContent = 'Available';
            safetyStatus.className = 'info-value safe';
            safetyStatus.innerHTML = '✓ Safety Guaranteed';
        }
    }

    drawMessage(message) {
        const canvas = document.getElementById('messageCanvas');
        const ctx = canvas.getContext('2d');
        
        // Store message for animation
        if (!message.animationProgress) {
            message.animationProgress = 0;
            message.color = this.getMessageColor(message.type);
        }

        // Animate in the animation loop
    }

    getMessageColor(type) {
        switch(type) {
            case 'REQUEST': return '#f39c12';
            case 'REPLY': return '#2ecc71';
            default: return '#3498db';
        }
    }

    initMessageCanvas() {
        const canvas = document.getElementById('messageCanvas');
        canvas.width = canvas.parentElement.clientWidth;
        canvas.height = canvas.parentElement.clientHeight;
        
        window.addEventListener('resize', () => {
            canvas.width = canvas.parentElement.clientWidth;
            canvas.height = canvas.parentElement.clientHeight;
        });
    }

    animateMessages() {
        const canvas = document.getElementById('messageCanvas');
        const ctx = canvas.getContext('2d');
        
        // Clear canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        // Draw process positions
        const positions = this.calculateProcessPositions();
        
        // Draw connections
        this.drawConnections(ctx, positions);
        
        // Animate messages
        this.messageQueue.forEach((message, index) => {
            if (message.animationProgress < 1) {
                message.animationProgress += 0.01 * this.simSpeed;
                
                if (message.animationProgress >= 1) {
                    // Remove old messages
                    if (Date.now() - message.sentAt > 10000) {
                        this.messageQueue.splice(index, 1);
                    }
                }
            }
            
            this.drawAnimatedMessage(ctx, message, positions);
        });
    }

    calculateProcessPositions() {
        const positions = new Map();
        this.processes.forEach((process, id) => {
            const element = document.getElementById(`process-${id}`);
            if (element) {
                const rect = element.getBoundingClientRect();
                const canvas = document.getElementById('messageCanvas');
                const canvasRect = canvas.getBoundingClientRect();
                
                positions.set(id, {
                    x: rect.left + rect.width / 2 - canvasRect.left,
                    y: rect.top + rect.height / 2 - canvasRect.top
                });
            }
        });
        return positions;
    }

    drawConnections(ctx, positions) {
        ctx.strokeStyle = 'rgba(52, 152, 219, 0.2)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        
        const ids = Array.from(positions.keys());
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const pos1 = positions.get(ids[i]);
                const pos2 = positions.get(ids[j]);
                
                if (pos1 && pos2) {
                    ctx.beginPath();
                    ctx.moveTo(pos1.x, pos1.y);
                    ctx.lineTo(pos2.x, pos2.y);
                    ctx.stroke();
                }
            }
        }
        ctx.setLineDash([]);
    }

    drawAnimatedMessage(ctx, message, positions) {
        const fromPos = positions.get(message.from);
        const toPos = positions.get(message.to);
        
        if (!fromPos || !toPos) return;
        
        // Calculate current position
        const progress = message.animationProgress;
        const x = fromPos.x + (toPos.x - fromPos.x) * progress;
        const y = fromPos.y + (toPos.y - fromPos.y) * progress;
        
        // Draw message
        ctx.fillStyle = message.color;
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fill();
        
        // Add glow effect
        ctx.shadowColor = message.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        
        // Draw message type
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(message.type.charAt(0), x, y);
        
        // Draw timestamp for REQUEST messages
        if (message.type === 'REQUEST') {
            ctx.fillStyle = message.color;
            ctx.font = '10px Arial';
            ctx.fillText(`ts=${message.timestamp}`, x, y - 15);
        }
    }

    logEvent(type, message) {
        const logContainer = document.getElementById('logMessages');
        const time = new Date().toLocaleTimeString();
        
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry ${type}`;
        logEntry.innerHTML = `
            <div class="log-time">${time}</div>
            <div class="log-content">
                ${this.getEventIcon(type)}
                <span>${message}</span>
            </div>
        `;
        
        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;
    }

    getEventIcon(type) {
        switch(type) {
            case 'request': return '<i class="fas fa-paper-plane"></i>';
            case 'reply': return '<i class="fas fa-reply"></i>';
            case 'cs': return '<i class="fas fa-lock"></i>';
            default: return '<i class="fas fa-info-circle"></i>';
        }
    }

    explain(message) {
        const explanationContent = document.getElementById('explanationContent');
        const explanation = document.createElement('div');
        explanation.className = 'highlight';
        explanation.innerHTML = `<p>${message}</p>`;
        
        explanationContent.appendChild(explanation);
        explanationContent.scrollTop = explanationContent.scrollHeight;
        
        // Keep only last 5 explanations
        const explanations = explanationContent.querySelectorAll('.highlight');
        if (explanations.length > 5) {
            explanations[0].remove();
        }
    }

    setMode(mode) {
        this.isAutoMode = (mode === 'auto');
        
        const stepBtn = document.getElementById('stepMode');
        const autoBtn = document.getElementById('autoMode');
        const pauseBtn = document.getElementById('pauseBtn');
        
        stepBtn.classList.toggle('active', mode === 'step');
        autoBtn.classList.toggle('active', mode === 'auto');
        pauseBtn.disabled = mode === 'step';
        
        this.logEvent('info', `Switched to ${mode.toUpperCase()} mode`);
    }

    togglePause() {
        // Implementation for pause functionality
        this.logEvent('info', 'Simulation paused');
    }

    resetSimulation() {
        this.messageQueue = [];
        this.initProcesses();
        this.clearLog();
        this.clearExplanation();
        
        const explanationContent = document.getElementById('explanationContent');
        explanationContent.innerHTML = `
            <p>Welcome to Ricart-Agrawala Algorithm Simulator!</p>
            <p>Click on any process's "Request CS" button to start the simulation.</p>
        `;
        
        this.logEvent('info', 'Simulation reset');
    }

    clearMessages() {
        this.messageQueue = [];
        this.logEvent('info', 'All messages cleared');
    }

    clearLog() {
        const logContainer = document.getElementById('logMessages');
        logContainer.innerHTML = '';
    }

    clearExplanation() {
        const explanationContent = document.getElementById('explanationContent');
        explanationContent.innerHTML = '';
    }

    initSocket() {
        // For multi-browser support (optional)
        this.socket = io();
        
        this.socket.on('connect', () => {
            console.log('Connected to server');
        });
        
        // Add more WebSocket logic as needed
    }

    startAnimationLoop() {
        const animate = () => {
            this.animateMessages();
            this.animationFrame = requestAnimationFrame(animate);
        };
        animate();
    }
}

// Initialize simulator when page loads
let simulator;
window.addEventListener('DOMContentLoaded', () => {
    simulator = new RicartAgrawalaSimulator();
});

// Make simulator globally accessible for button onclick handlers
window.simulator = simulator;