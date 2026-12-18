# Sketchpad

A small diagram and whiteboard tool for laptops and tablets. Plain HTML, CSS and JavaScript: no libraries, no build step, no server.

## Run it
Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

Any static host (for example GitHub Pages) can serve it as it is.

## Features
- Hand-drawn look with no sharp corners: rounded rectangle (hold Shift for a square), diamond, ellipse, arrow, line, freehand pen, text, labels inside shapes and on lines and arrows
- Network shapes (the Network button, or N): router, switch, layer 3 switch, firewall, wireless access point, wireless controller, server, PC / laptop and cloud. Pick one, then tap to place it or drag to size it; its name goes underneath
- Smart draw (S): a rough freehand rounded rectangle or square, diamond, ellipse, line, or straight, curved or right-angled arrow becomes a clean shape; a curved or bent stroke becomes a bent line, and a head can be drawn with it or just after it; any other stroke is removed. Turn it off to draw freehand
- Arrow heads on either or both ends: draw a "V" or a barb on any line's tip with Smart draw, or select the line and tap the button past an end
- Bend a straight arrow or line by dragging its middle handle
- Double-click an item to select it, then resize or rotate; click outside to return to the pen
- Triple-click to type: a label inside a shape or on a line or arrow, or text on empty canvas
- Select, move, resize, rotate, duplicate, delete, eraser, undo and redo
- Coloured shapes are filled with scribbled strokes; the button beside the fill colours switches to a flat fill
- Right-click (or press and hold) an item to duplicate or delete it
- Change text size: select it, then scroll over it (mouse wheel or two fingers on a trackpad), tap A− / A+, or press [ and ]
- Lines and arrows stick to shapes they start or end on, and follow them
- Cut, copy and paste, also between diagrams (Ctrl+X, C, V or the right-click menu)
- Bring to front and send to back (Shift+] and Shift+[)
- Opens with the pen selected
- Laser pointer (K): drag to point; the trail fades and is never saved
- Light or bold text (the B button, or Ctrl+B)
- Light and dark themes: the button beside the diagram name cycles Auto (follows your device), Light and Dark; PNG exports use the theme you see
- Fullscreen (F) and Present mode (Shift+F), which also hides the toolbars; they return at the top and bottom edges, Esc exits
- Snap and alignment guides (G to turn on or off, hold Alt to drag freely): dragged, resized and newly drawn shapes line up with the edges and middles of others
- Tidy up (Shift+T): lines up and evens out shapes (the selection, or everything), levels nearly straight lines, and shows an Undo button; one undo restores your layout
- Arrange as a flow (the Arrange button, or Shift+A): lays connected shapes out top to bottom or left to right, bends long arrows around the layers, and keeps your drawing order as the starting point; one undo restores your layout
- Pan and zoom (scroll, Ctrl+scroll, Space-drag, two-finger pinch)
- Several diagrams, autosaved in the browser after every change (and while typing). Opened as a Claude artifact, they are also backed up to your own Claude account, so a refresh or a new browser keeps them (see cloud.js)
- Export as PNG or as a `.json` file, and import that file

## Shortcuts
V select, H hand, R rounded rectangle, D diamond, O ellipse, A arrow, L line, P pen, T text, E eraser.
S smart draw, Ctrl+Z undo, Ctrl+Shift+Z redo, Ctrl+D duplicate, Ctrl+A select all. Hold Shift for squares, circles and 45° lines.

## Files
- `devices.js`: the network symbols
- `shapes.js`: geometry and drawing
- `recognize.js`: smart draw (test with `node tests/recognize.test.js`)
- `arrange.js`: Arrange as a flow (test with `node tests/arrange.test.js`; `node tests/arrange.stress.js [seed]` arranges 50 random diagrams and checks them)
- `bind.js`: arrows that stick to shapes (test with `node tests/reflow.test.js`)
- `tidy.js`: Tidy up (test with `node tests/tidy.test.js`)
- `snap.js`: alignment guides
- `bind.js`: arrows that stick to shapes
- `cloud.js`: optional backup to a Claude account (does nothing elsewhere)
- `laser.js`: the pointer trail
- `storage.js`: saving and file validation
- `app.js`: tools, input and interface

## Data
Diagrams stay in the browser that made them. Nothing is uploaded.

## License
The handwriting font in `fonts/` is Kalam, under the SIL Open Font License (`fonts/OFL.txt`); keep that file with the font.

Not chosen yet. Add a `LICENSE` file before publishing if others may reuse the code.
