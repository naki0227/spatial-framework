// 空間機能が無いブラウザでは Reality が空になるため、対応の有無を先に確かめる。
import * as React from 'react';
import { SpatialBoot, WebSpatialRuntime, useSpatialReady } from '@webspatial/react-sdk';

const NEEDED = ['Reality', 'BoxEntity', 'SpatialDragEvent', 'SpatialDragEndEvent'] as const;
export const missing = () => NEEDED.filter((key) => !WebSpatialRuntime.supports(key));

function Gate({ scene }: { scene: React.ComponentType }) {
  const Scene = scene;
  const ready = useSpatialReady();
  const lacking = missing();
  if (lacking.length > 0) return <p>この環境では遊べません（不足: {lacking.join(', ')}）</p>;
  // useMetrics の実装は読み込み完了後に組み込んだ部品でだけ使える
  return ready ? <Scene /> : null;
}

export function App({ scene }: { scene: React.ComponentType }) {
  return (
    <SpatialBoot>
      <Gate scene={scene} />
    </SpatialBoot>
  );
}
