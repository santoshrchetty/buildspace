'use client';

import { useEditorStore } from '@/store';
import { TOOLS } from '@/constants';
import { SelectTool } from './SelectTool';
import { WallTool } from './WallTool';
import { TrimTool } from './TrimTool';
import { SimpleLineTool } from './SimpleLineTool';
import { LineTool } from './LineTool';
import { ArcTool } from './ArcTool';
import { CircleTool } from './CircleTool';
import { RectangleTool } from './RectangleTool';
import { ExtrudeTool } from './ExtrudeTool';
import { BooleanTool } from './BooleanTool';
import { MoveTool } from './MoveTool';
import { RotateTool } from './RotateTool';
import { FloorTool } from './FloorTool';
import { ObjectTool } from './ObjectTool';
import { MeasureTool } from './MeasureTool';
import { FaceTool } from './FaceTool';
import { CreateShapeTool } from './CreateShapeTool';
import { DoorWindowTool } from './DoorWindowTool';
import { RoomTool } from './RoomTool';
import { CopyTool } from './CopyTool';
import { OffsetTool } from './OffsetTool';
import { PushPullTool } from './PushPullTool';
import { PushTool } from './PushTool';
import { ExtendTool } from './ExtendTool';
import { WallTrimTool } from './WallTrimTool';
import { ImportImageTool } from './ImportImageTool';
import { KitchenTool } from './KitchenTool';
import { FaceJoinTool } from './FaceJoinTool';
import { FilletChamferTool } from './FilletChamferTool';
import { VertexTool } from './VertexTool';

export function ToolHandler() {
  const activeTool = useEditorStore((s) => s.activeTool);

  switch (activeTool) {
    case TOOLS.WALL:
      return <WallTool />;
    case TOOLS.TRIM:
      return <TrimTool />;
    case TOOLS.SIMPLELINE:
      return <SimpleLineTool />;
    case TOOLS.LINE:
      return <LineTool />;
    case TOOLS.ARC:
      return <ArcTool />;
    case TOOLS.CIRCLE:
      return <CircleTool />;
    case TOOLS.RECTANGLE:
      return <RectangleTool />;
    case TOOLS.EXTRUDE:
      return <ExtrudeTool />;
    case TOOLS.JOIN:
      return <BooleanTool mode="join" />;
    case TOOLS.CUT:
      return <BooleanTool mode="cut" />;
    case TOOLS.MOVE:
      return <MoveTool />;
    case TOOLS.ROTATE:
      return <RotateTool />;
    case TOOLS.FLOOR:
      return <FloorTool />;
    case TOOLS.OBJECT:
      return <ObjectTool />;
    case TOOLS.MEASURE:
      return <MeasureTool />;
    case TOOLS.FACE:
      return <FaceTool />;
    case TOOLS.CREATESHAPE:
      return <CreateShapeTool />;
    case TOOLS.DOOR:
      return <DoorWindowTool mode="door" />;
    case TOOLS.WINDOW:
      return <DoorWindowTool mode="window" />;
    case TOOLS.SLIDINGDOOR:
      return <DoorWindowTool mode="sliding-door" />;
    case TOOLS.ROOM:
      return <RoomTool />;
    case TOOLS.COPY:
      return <CopyTool />;
    case TOOLS.OFFSET:
      return <OffsetTool />;
    case TOOLS.PUSHPULL:
      return <PushPullTool />;
    case TOOLS.PUSH:
      return <PushTool />;
    case TOOLS.EXTEND:
      return <ExtendTool />;
    case TOOLS.WALLTRIM:
      return <WallTrimTool />;
    case TOOLS.IMPORTIMAGE:
      return <ImportImageTool />;
    case TOOLS.KITCHEN:
      return <KitchenTool />;
    case TOOLS.FACEJOIN:
      return <FaceJoinTool />;
    case TOOLS.FILLET:
      return <FilletChamferTool mode="fillet" />;
    case TOOLS.CHAMFER:
      return <FilletChamferTool mode="chamfer" />;
    case TOOLS.VERTEX:
      return <VertexTool />;
    case TOOLS.SELECT:
    default:
      return <SelectTool />;
  }
}
