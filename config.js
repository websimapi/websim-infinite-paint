export const SETTINGS = {
    // Canvas settings
    BRUSH_SIZE: 10,
    
    // Color settings
    COLOR_CHANGE_INTERVAL: 1000, // Time in ms between color changes
    COLOR_STEPS: 18, // How many colors in the rainbow cycle
    DEFAULT_COLOR: 0x000000, // Default black color
    
    // Performance settings
    BATCH_SIZE: 100, // How many points to batch before rendering
    
    // Positioning
    PAN_SPEED: 1.2, // How fast the canvas moves when dragging
    INITIAL_ZOOM: 1, // Initial zoom level
    ZOOM_SPEED: 0.1, // How fast zoom changes with wheel
    MIN_ZOOM: 0.1, // Minimum zoom level
    MAX_ZOOM: 5, // Maximum zoom level
};