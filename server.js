const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);

// ✅ Socket.IO with CORS for Netlify
const io = new Server(server, {
    cors: {
        origin: "*", // later you can restrict to Netlify URL
        methods: ["GET", "POST"]
    }
});

// ✅ Basic API / health check
app.get('/', (req, res) => {
    res.json({
        message: "Backend is running successfully 🚀",
        status: "OK"
    });
});

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        timestamp: new Date().toISOString()
    });
});

// ✅ Socket.IO Logic
io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);

    // Process state updates
    socket.on('process-update', (data) => {
        socket.broadcast.emit('process-update', data);
    });

    // Message passing
    socket.on('send-message', (message) => {
        io.emit('receive-message', message); 
        // using emit instead of to(id) for demo clarity
    });

    // Simulation control events
    socket.on('simulation-control', (control) => {
        socket.broadcast.emit('simulation-control', control);
    });

    socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
    });
});

// ✅ Required for Render
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
