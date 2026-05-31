# Fillet/Chamfer Tool - Extruded Rectangle Support

## Changes Made

### 1. Fixed Profile Shape Building (`edgeOps.ts`)
- **Issue**: Rectangle and polygon shapes weren't properly matching the coordinate system used by ProfileMesh rendering
- **Fix**: Restored Y-axis flip (`-data.points[i][1]`) to match ProfileMesh's buildShape function
- **Impact**: Ensures shape geometry is built consistently between rendering and CSG operations

### 2. Fixed Profile Transform Application (`edgeOps.ts`)
- **Issue**: Profile objects need a -90° X-axis rotation to match their visual representation
- **Fix**: Added special handling for profile objects to apply the same rotation used in ProfileMesh rendering
- **Code**:
  ```typescript
  if (obj.type === 'profile') {
    rotation = new THREE.Euler(-Math.PI / 2 + obj.rotation[0], obj.rotation[1], obj.rotation[2]);
  }
  ```
- **Impact**: CSG geometry now aligns with the visual mesh, enabling proper edge detection

### 3. Fixed Fillet Arc Direction (`edgeOps.ts`)
- **Issue**: Fillet was creating a convex (outward) curve instead of concave (inward)
- **Fix**: Reversed the arc interpolation from `perp1 → perp0` instead of `perp0 → perp1`
- **Code**:
  ```typescript
  // Interpolate from perp1 to perp0 (reversed) along circular arc
  const offsetDir = perp1.clone().multiplyScalar(cos * radius)
    .add(perp0.clone().multiplyScalar(sin * radius));
  ```
- **Impact**: Fillet now correctly removes material with an inward curve, matching expected behavior

### 4. Enhanced Edge Cache Building (`FilletChamferTool.tsx`)
- **Issue**: Tool was attempting to process non-solid objects and flat profiles
- **Fix**: Added filtering to skip:
  - Non-solid objects (walls, floors, furniture, openings)
  - Flat profiles (extrudeHeight <= 0)
- **Added**: Debug logging to track which objects are being cached and why some fail

### 5. Added Comprehensive Debug Logging (`edgeOps.ts`)
- **objectToCSG**: Logs conversion success/failure for each object type
- **Edge detection**: Logs number of edges found per object
- **Validation**: Checks for empty geometry and missing face groups
- **Impact**: Easier troubleshooting when operations don't work as expected

### 6. Added Validation Checks (`edgeOps.ts`)
- Check for empty vertex arrays after geometry generation
- Check for missing or empty face groups
- Early return with error messages when conversion fails
- **Impact**: Prevents silent failures and provides clear error messages

## How It Works Now

1. **Rectangle Creation**: User draws a rectangle with RectangleTool (creates ProfileObject with extrudeHeight=0)
2. **Extrusion**: User uses ExtrudeTool to set extrudeHeight > 0
3. **Edge Detection**: FilletChamferTool converts ProfileObject to CSGObject:
   - Builds THREE.Shape with Y-axis flip
   - Creates ExtrudeGeometry
   - Applies -90° X rotation to match visual representation
   - Applies position/scale transforms
   - Detects edges from the resulting geometry
4. **Fillet/Chamfer**: User hovers over edges and clicks to apply operation

## Testing Checklist

- [ ] Create a rectangle and extrude it
- [ ] Activate fillet tool (should see edges highlighted on hover)
- [ ] Click an edge to apply fillet (should create rounded edge)
- [ ] Activate chamfer tool (should see edges highlighted)
- [ ] Click an edge to apply chamfer (should create beveled edge)
- [ ] Test with different rectangle sizes
- [ ] Test with rotated rectangles
- [ ] Test with scaled rectangles
- [ ] Verify console logs show successful conversion

## Debug Console Output

When working correctly, you should see:
```
Successfully converted profile to CSG: Rectangle shape: rectangle height: 1
CSG conversion complete: Rectangle vertices: 72 faces: 6
Cached edges for Rectangle : 12 edges
```

When hovering over edges:
```
(Edge detection and preview generation logs)
```

When applying operation:
```
applyToEdge called: {objectId: "...", edgeIndex: 5, mode: "fillet", radius: 0.02}
Applying operation to edge: {v0: Vector3, v1: Vector3, ...}
Operation successful, updating scene
```

## Known Limitations

- Radius limits are hardcoded (0.01m to 0.5m)
- No validation that radius is smaller than edge length
- Concave edges (>180°) may produce unexpected results
- Multiple consecutive operations on same edge not validated


## Technical Details: Fillet Direction Fix

### The Problem
The fillet operation was creating a **convex** (bulging outward) curve instead of a **concave** (curving inward) cut.

```
BEFORE (Wrong - Convex):          AFTER (Correct - Concave):
     ___                               ___
    |   \___                          |   
    |       \                         |  /
    |        |                        | /
    |________|                        |/______

Material added (wrong!)           Material removed (correct!)
```

### The Root Cause
In `buildFilletSolid`, the arc was interpolated from `perp0` to `perp1`:
```typescript
// WRONG: Creates outward bulge
const offsetDir = perp0.clone().multiplyScalar(cos * radius)
  .add(perp1.clone().multiplyScalar(sin * radius));
```

This created a quarter-cylinder that extended **away** from the edge, adding material instead of removing it.

### The Solution
Reverse the interpolation direction from `perp1` to `perp0`:
```typescript
// CORRECT: Creates inward curve
const offsetDir = perp1.clone().multiplyScalar(cos * radius)
  .add(perp0.clone().multiplyScalar(sin * radius));
```

Also swap the flat side connections to match:
```typescript
// BEFORE:
addQuad(positions, a0, a1, arcPoints1[0], arcPoints0[0]);
addQuad(positions, a0, arcPoints0[segments], arcPoints1[segments], a1);

// AFTER:
addQuad(positions, a0, a1, arcPoints1[segments], arcPoints0[segments]);
addQuad(positions, a0, arcPoints0[0], arcPoints1[0], a1);
```

### Why This Works
- `perp0` and `perp1` are perpendicular vectors pointing **into** each face from the edge
- The arc needs to sweep **between** these two perpendiculars
- Starting from `perp1` and ending at `perp0` creates the correct concave shape
- The CSG subtract operation then removes this volume, creating the rounded fillet

### Chamfer vs Fillet
- **Chamfer**: Uses a triangular prism (straight cut) - direction doesn't matter as much
- **Fillet**: Uses a quarter-cylinder (curved cut) - direction is critical for correct concave shape
