import { ARM, armPose } from './robot'
import type { Point } from '../geometry/vec'

/** The arm drawn in board units, inside the board's SVG. */
/** While idle the arm is drawn faintly, so it doesn't compete with the puzzle. */
export function RobotArm({ hand, closed, active }: { hand: Point; closed: boolean; active: boolean }) {
  const { elbow, hand: h } = armPose(hand)
  const dir = Math.atan2(h.y - elbow.y, h.x - elbow.x)
  const deg = (dir * 180) / Math.PI
  const spread = closed ? 0.14 : 0.32
  return (
    <g className={`robot${active ? ' active' : ''}`} aria-hidden="true">
      <rect className="robot-mount" x={ARM.base.x - 0.9} y={0} width={1.8} height={0.4} rx={0.12} />
      <line className="robot-link upper" x1={ARM.base.x} y1={ARM.base.y + 0.3} x2={elbow.x} y2={elbow.y} />
      <line className="robot-link fore" x1={elbow.x} y1={elbow.y} x2={h.x} y2={h.y} />
      <circle className="robot-joint" cx={ARM.base.x} cy={ARM.base.y + 0.3} r={0.3} />
      <circle className="robot-joint" cx={elbow.x} cy={elbow.y} r={0.26} />
      {/* Gripper: a wrist and two fingers pointing along the forearm. */}
      <g transform={`translate(${h.x} ${h.y}) rotate(${deg})`}>
        <rect className="robot-wrist" x={-0.5} y={-0.24} width={0.42} height={0.48} rx={0.08} />
        <rect className="robot-finger" x={-0.1} y={-spread - 0.07} width={0.42} height={0.12} rx={0.05} />
        <rect className="robot-finger" x={-0.1} y={spread - 0.05} width={0.42} height={0.12} rx={0.05} />
      </g>
    </g>
  )
}
