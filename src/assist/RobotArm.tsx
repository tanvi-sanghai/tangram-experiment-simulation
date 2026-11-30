import { useRef } from 'react'
import { armPose } from './robot'
import type { Point } from '../geometry/vec'

/** The arm drawn in board units, inside the board's SVG. Slightly faded while idle. */
export function RobotArm({ hand, closed, active, fold = 0 }: { hand: Point; closed: boolean; active: boolean; fold?: number }) {
  // Each frame starts from the last pose, so the arm moves smoothly; at rest it folds up again.
  const last = useRef<Point[] | undefined>(undefined)
  const { joints } = armPose(hand, active ? last.current : undefined, fold)
  last.current = active ? joints : undefined
  const [base, , wrist, h] = joints
  const deg = (Math.atan2(h.y - wrist.y, h.x - wrist.x) * 180) / Math.PI
  const spread = closed ? 0.14 : 0.32
  const widths = [0.38, 0.3, 0.24]
  return (
    <g className={`robot${active ? ' active' : ''}`} aria-hidden="true">
      <rect className="robot-mount" x={base.x - 0.8} y={base.y - 0.05} width={1.6} height={0.35} rx={0.1} />
      {joints.slice(1).map((j, i) => (
        <line key={i} className="robot-link" strokeWidth={widths[i]} x1={joints[i].x} y1={joints[i].y} x2={j.x} y2={j.y} />
      ))}
      {joints.slice(0, 3).map((j, i) => (
        <circle key={i} className="robot-joint" cx={j.x} cy={j.y} r={i === 0 ? 0.28 : 0.22} />
      ))}
      {/* Gripper: a wrist and two fingers pointing along the last link. */}
      <g transform={`translate(${h.x} ${h.y}) rotate(${deg})`}>
        <rect className="robot-wrist" x={-0.5} y={-0.24} width={0.42} height={0.48} rx={0.08} />
        <rect className="robot-finger" x={-0.1} y={-spread - 0.07} width={0.42} height={0.12} rx={0.05} />
        <rect className="robot-finger" x={-0.1} y={spread - 0.05} width={0.42} height={0.12} rx={0.05} />
      </g>
    </g>
  )
}
