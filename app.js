import { Application, Container, Graphics, utils } from 'pixi.js';
import { SETTINGS } from './config.js';

class InfinitePaint {
    constructor() {
        this.room = new WebsimSocket();
        this.app = new Application({
            resizeTo: window,
            antialias: true,
            backgroundAlpha: 0,
            autoDensity: true,
            resolution: window.devicePixelRatio || 1,
        });
        document.getElementById('paintCanvas').appendChild(this.app.view);
        
        this.colorIndicator = document.getElementById('colorIndicator');
        this.container = new Container();
        this.pointsContainer = new Container();
        this.container.addChild(this.pointsContainer);
        this.app.stage.addChild(this.container);
        
        // Set default color to black
        this.colorIndicator.style.backgroundColor = '#000000';
        
        this.points = {};
        this.isPainting = false;
        this.isDragging = false;
        this.lastPosition = { x: 0, y: 0 };
        this.pointsBatch = [];
        this.paintTime = 0;
        this.colorIndex = 0;
        
        this.setupEvents();
        this.initialize();
    }
    
    async initialize() {
        await this.room.initialize();
        
        // Initialize our presence
        this.room.updatePresence({
            colorIndex: 0
        });
        
        // Subscribe to room state changes
        this.room.subscribeRoomState(this.handleRoomStateChange.bind(this));
        
        // Subscribe to presence changes
        this.room.subscribePresence(this.handlePresenceChange.bind(this));
        
        // Set up the app ticker
        this.app.ticker.add(this.tick.bind(this));
        
        // Center the container
        this.container.x = this.app.screen.width / 2;
        this.container.y = this.app.screen.height / 2;
        this.container.scale.set(SETTINGS.INITIAL_ZOOM);
        
        // Render existing points
        if (this.room.roomState.points) {
            this.renderInitialPoints(this.room.roomState.points);
        }
    }
    
    setupEvents() {
        // Mouse events
        this.app.view.addEventListener('mousedown', this.handlePointerDown.bind(this));
        window.addEventListener('mousemove', this.handlePointerMove.bind(this));
        window.addEventListener('mouseup', this.handlePointerUp.bind(this));
        
        // Touch events
        this.app.view.addEventListener('touchstart', this.handlePointerDown.bind(this));
        window.addEventListener('touchmove', this.handlePointerMove.bind(this));
        window.addEventListener('touchend', this.handlePointerUp.bind(this));
        
        // Mouse wheel for zooming
        this.app.view.addEventListener('wheel', this.handleWheel.bind(this));
        
        // Window resize
        window.addEventListener('resize', () => {
            this.app.renderer.resize(window.innerWidth, window.innerHeight);
        });
    }
    
    handleRoomStateChange(roomState) {
        // If we're receiving new points, render them
        if (roomState.points) {
            // Find points that we don't already have rendered
            for (const id in roomState.points) {
                if (!this.points[id]) {
                    this.renderPoint(id, roomState.points[id]);
                }
            }
        }
    }
    
    handlePresenceChange(presence) {
        // Update our color indicator based on our color index
        const myPresence = presence[this.room.clientId];
        if (myPresence) {
            this.colorIndex = myPresence.colorIndex || 0;
            this.updateColorIndicator();
        }
    }
    
    renderInitialPoints(points) {
        for (const id in points) {
            this.renderPoint(id, points[id]);
        }
    }
    
    renderPoint(id, point) {
        const { x, y, colorIndex } = point;
        
        // Create a circle graphic
        const graphic = new Graphics();
        const color = this.getColorFromIndex(colorIndex);
        
        graphic.beginFill(color);
        graphic.drawCircle(0, 0, SETTINGS.BRUSH_SIZE);
        graphic.endFill();
        
        graphic.x = x;
        graphic.y = y;
        
        this.pointsContainer.addChild(graphic);
        this.points[id] = graphic;
    }
    
    getColorFromIndex(index) {
        // If index is 0, return black
        if (index === 0) {
            return SETTINGS.DEFAULT_COLOR;
        }
        
        // Create a rainbow cycle of colors
        const hue = ((index - 1) % SETTINGS.COLOR_STEPS) * (360 / SETTINGS.COLOR_STEPS);
        return utils.rgb2hex([
            ...this.hslToRgb(hue / 360, 1, 0.5)
        ]);
    }
    
    hslToRgb(h, s, l) {
        let r, g, b;
        
        if (s === 0) {
            r = g = b = l;
        } else {
            const hue2rgb = (p, q, t) => {
                if (t < 0) t += 1;
                if (t > 1) t -= 1;
                if (t < 1/6) return p + (q - p) * 6 * t;
                if (t < 1/2) return q;
                if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
                return p;
            };
            
            const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
            const p = 2 * l - q;
            
            r = hue2rgb(p, q, h + 1/3);
            g = hue2rgb(p, q, h);
            b = hue2rgb(p, q, h - 1/3);
        }
        
        return [r, g, b];
    }
    
    updateColorIndicator() {
        const color = this.getColorFromIndex(this.colorIndex);
        this.colorIndicator.style.backgroundColor = `#${color.toString(16).padStart(6, '0')}`;
    }
    
    tick(delta) {
        // If painting, increment paint time and update color
        if (this.isPainting) {
            this.paintTime += delta;
            if (this.paintTime >= SETTINGS.COLOR_CHANGE_INTERVAL / (16.67 * 1.5)) { // Roughly convert from ms to frames
                this.paintTime = 0;
                this.colorIndex = (this.colorIndex + 1) % SETTINGS.COLOR_STEPS;
                this.room.updatePresence({
                    colorIndex: this.colorIndex
                });
            }
        }
        
        // Process batched points
        if (this.pointsBatch.length > 0) {
            const pointsToAdd = {};
            
            // Process the batch
            for (const point of this.pointsBatch) {
                const id = `point-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
                pointsToAdd[id] = point;
            }
            
            // Update room state with new points
            this.room.updateRoomState({
                points: pointsToAdd
            });
            
            this.pointsBatch = [];
        }
    }
    
    handlePointerDown(e) {
        e.preventDefault();
        const position = this.getPointerPosition(e);
        
        // Right click or multi-touch for dragging
        if (e.button === 2 || (e.touches && e.touches.length > 1)) {
            this.isDragging = true;
            this.lastPosition = position;
            return;
        }
        
        // Left click or single touch for painting
        this.isPainting = true;
        this.addPoint(position.x, position.y);
    }
    
    handlePointerMove(e) {
        e.preventDefault();
        const position = this.getPointerPosition(e);
        
        if (this.isDragging) {
            // Pan the canvas
            const dx = position.x - this.lastPosition.x;
            const dy = position.y - this.lastPosition.y;
            
            this.container.x += dx * SETTINGS.PAN_SPEED;
            this.container.y += dy * SETTINGS.PAN_SPEED;
            
            this.lastPosition = position;
        } else if (this.isPainting) {
            // Add a point where the user is painting
            this.addPoint(position.x, position.y);
        }
    }
    
    handlePointerUp(e) {
        e.preventDefault();
        this.isPainting = false;
        this.isDragging = false;
    }
    
    handleWheel(e) {
        e.preventDefault();
        
        // Calculate new scale
        let newScale = this.container.scale.x - (Math.sign(e.deltaY) * SETTINGS.ZOOM_SPEED);
        newScale = Math.max(SETTINGS.MIN_ZOOM, Math.min(SETTINGS.MAX_ZOOM, newScale));
        
        // Get mouse position
        const mousePos = {
            x: e.clientX,
            y: e.clientY
        };
        
        // Calculate world position of mouse
        const worldPos = {
            x: (mousePos.x - this.container.x) / this.container.scale.x,
            y: (mousePos.y - this.container.y) / this.container.scale.y
        };
        
        // Scale
        this.container.scale.set(newScale);
        
        // Translate to keep mouse position
        this.container.x = mousePos.x - worldPos.x * newScale;
        this.container.y = mousePos.y - worldPos.y * newScale;
    }
    
    getPointerPosition(e) {
        let x, y;
        
        if (e.touches) {
            // Touch event
            x = e.touches[0].clientX;
            y = e.touches[0].clientY;
        } else {
            // Mouse event
            x = e.clientX;
            y = e.clientY;
        }
        
        return { x, y };
    }
    
    addPoint(clientX, clientY) {
        // Convert screen coordinates to world coordinates
        const worldPos = this.screenToWorld(clientX, clientY);
        
        // Add the point to the batch
        this.pointsBatch.push({
            x: worldPos.x,
            y: worldPos.y,
            colorIndex: this.colorIndex
        });
        
        // If we've reached the batch size, process immediately
        if (this.pointsBatch.length >= SETTINGS.BATCH_SIZE) {
            this.app.ticker.update();
        }
    }
    
    screenToWorld(screenX, screenY) {
        // Convert screen coordinates to world coordinates
        return {
            x: (screenX - this.container.x) / this.container.scale.x,
            y: (screenY - this.container.y) / this.container.scale.y
        };
    }
}

// Initialize the app when the page loads
document.addEventListener('DOMContentLoaded', () => {
    new InfinitePaint();
    
    // Prevent right-click context menu
    document.addEventListener('contextmenu', e => e.preventDefault());
});