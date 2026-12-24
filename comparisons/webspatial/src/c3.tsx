// Box Carry: 位置はアプリが持ち、onSpatialDrag の移動量を足して描き直す。
import * as React from 'react';
import { useRef, useState } from 'react';
import {
  BoxEntity,
  type EntityEventHandler,
  Reality,
  SceneGraph,
  UnlitMaterial,
  useMetrics,
} from '@webspatial/react-sdk';

type Vec3 = { x: number; y: number; z: number };
export type CarryState = 'idle' | 'held' | 'placed' | 'dropped';

const TABLE_TOP = -0.1;
const BOX = 0.2;
const REST_Y = TABLE_TOP + BOX / 2;
const START: Vec3 = { x: -0.25, y: REST_Y, z: 0 };
const TARGET: Vec3 = { x: 0.25, y: REST_Y, z: 0 };
const TARGET_RADIUS = 0.15;
const COLOR = { idle: '#3b82f6', held: '#f59e0b', placed: '#22c55e', dropped: '#ef4444' };

const inTarget = (p: Vec3) =>
  Math.hypot(p.x - TARGET.x, p.y - TARGET.y, p.z - TARGET.z) <= TARGET_RADIUS;

export function BoxCarry(props: { onStateChange?: (state: CarryState, position: Vec3) => void }) {
  const [state, setState] = useState<CarryState>('idle');
  const [position, setPosition] = useState(START);
  const [scale, setScale] = useState(1);
  const scaleAtStart = useRef<number | null>(null);
  const origin = useRef(START);
  const last = useRef(START);
  const { pointToPhysical } = useMetrics();

  const change = (next: CarryState) => {
    setState(next);
    props.onStateChange?.(next, last.current);
  };

  // 公開の型では BoxEntity にイベントが無いため、親の Reality で受けて対象を見分ける。
  const events: EntityEventHandler = {
    onSpatialDragStart: (event) => {
      if (event.target.id !== 'box') return;
      origin.current = last.current;
      change('held');
    },
    onSpatialDrag: (event) => {
      if (event.target.id !== 'box') return;
      // 2.0.0 の移動量はポイント単位・Y 下向き。メートル・Y 上向きへ直す。
      last.current = {
        x: origin.current.x + pointToPhysical(event.translationX),
        y: origin.current.y - pointToPhysical(event.translationY),
        z: origin.current.z + pointToPhysical(event.translationZ),
      };
      setPosition(last.current);
    },
    // 終了に最終位置も取り消しの別も含まれないので、最後の移動で判定する。
    onSpatialDragEnd: (event) => {
      if (event.target.id === 'box') change(inTarget(last.current) ? 'placed' : 'dropped');
    },
    onSpatialMagnify: (event) => {
      if (event.target.id !== 'box') return;
      scaleAtStart.current ??= scale;
      setScale(Math.min(2, Math.max(0.5, scaleAtStart.current * event.magnification)));
    },
    onSpatialMagnifyEnd: () => {
      scaleAtStart.current = null;
    },
  };

  return (
    <Reality style={{ width: '100%', height: '600px' }} {...events}>
      <UnlitMaterial id="table" color="#8b7355" />
      <UnlitMaterial id="target" color="#ffffff" />
      <UnlitMaterial id="idle" color={COLOR.idle} />
      <UnlitMaterial id="held" color={COLOR.held} />
      <UnlitMaterial id="placed" color={COLOR.placed} />
      <UnlitMaterial id="dropped" color={COLOR.dropped} />
      <SceneGraph>
        <BoxEntity
          position={{ x: 0, y: TABLE_TOP - 0.02, z: 0 }}
          width={1}
          height={0.04}
          depth={0.6}
          materials={['table']}
        />
        <BoxEntity
          position={{ x: TARGET.x, y: TABLE_TOP + 0.003, z: TARGET.z }}
          width={TARGET_RADIUS * 2}
          height={0.002}
          depth={TARGET_RADIUS * 2}
          materials={['target']}
        />
        <BoxEntity
          id="box"
          enableInput
          position={position}
          scale={{ x: scale, y: scale, z: scale }}
          width={BOX}
          height={BOX}
          depth={BOX}
          materials={[state]}
        />
      </SceneGraph>
    </Reality>
  );
}
