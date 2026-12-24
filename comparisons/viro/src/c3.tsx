// Box Carry: 移動は Viro の onDrag、開始と終了は onClickState で受ける。
import * as React from 'react';
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  ViroAmbientLight,
  ViroBox,
  ViroClickStateTypes,
  ViroMaterials,
  ViroNode,
  ViroPinchStateTypes,
  ViroQuad,
} from '@reactvision/react-viro';

type Vec3 = [number, number, number];
export type CarryState = 'idle' | 'held' | 'placed' | 'dropped';

const TABLE_TOP = -0.25;
const BOX = 0.2;
const REST_Y = TABLE_TOP + BOX / 2;
const START: Vec3 = [-0.25, REST_Y, -1.2];
const TARGET: Vec3 = [0.25, REST_Y, -1.2];
const TARGET_RADIUS = 0.15;

ViroMaterials.createMaterials({
  table: { diffuseColor: '#8b7355', lightingModel: 'Lambert' },
  target: { diffuseColor: '#ffffff', lightingModel: 'Constant' },
  idle: { diffuseColor: '#3b82f6', lightingModel: 'Lambert' },
  held: { diffuseColor: '#f59e0b', lightingModel: 'Lambert' },
  placed: { diffuseColor: '#22c55e', lightingModel: 'Lambert' },
  dropped: { diffuseColor: '#ef4444', lightingModel: 'Lambert' },
});

const inTarget = (p: Vec3) =>
  Math.hypot(p[0] - TARGET[0], p[1] - TARGET[1], p[2] - TARGET[2]) <= TARGET_RADIUS;

export function BoxCarry(props: { onStateChange?: (state: CarryState, position: Vec3) => void }) {
  const [state, setState] = useState<CarryState>('idle');
  const held = useRef(false);
  const last = useRef<Vec3>(START);
  const [scale, setScale] = useState(1);
  const scaleAtStart = useRef(1);

  const change = (next: CarryState) => {
    held.current = next === 'held';
    setState(next);
    props.onStateChange?.(next, last.current);
  };

  // 手の見失いは CLICK_UP として届き、意図した離しと区別できない。アプリの切替だけここで拾う。
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active' && held.current) change('dropped');
    });
    return () => subscription.remove();
  });

  return (
    <ViroNode>
      <ViroAmbientLight color="#ffffff" />
      <ViroBox
        position={[0, TABLE_TOP - 0.02, -1.2]}
        width={1}
        height={0.04}
        length={0.6}
        materials="table"
      />
      <ViroQuad
        position={[TARGET[0], TABLE_TOP + 0.005, TARGET[2]]}
        rotation={[-90, 0, 0]}
        width={TARGET_RADIUS * 2}
        height={TARGET_RADIUS * 2}
        materials="target"
      />
      <ViroBox
        position={START}
        width={BOX}
        height={BOX}
        length={BOX}
        scale={[scale, scale, scale]}
        materials={state}
        onPinch={(pinchState, factor) => {
          if (pinchState === ViroPinchStateTypes.PINCH_START) scaleAtStart.current = scale;
          else setScale(Math.min(2, Math.max(0.5, scaleAtStart.current * factor)));
        }}
        dragType="FixedDistance"
        onDrag={(position) => {
          last.current = position as Vec3;
        }}
        onClickState={(clickState) => {
          if (clickState === ViroClickStateTypes.CLICK_DOWN) change('held');
          if (clickState === ViroClickStateTypes.CLICK_UP && held.current) {
            change(inTarget(last.current) ? 'placed' : 'dropped');
          }
        }}
      />
    </ViroNode>
  );
}
