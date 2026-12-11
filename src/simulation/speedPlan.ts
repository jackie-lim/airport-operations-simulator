import { calculateKinematicStep } from './kinematics';
import type { MeasuredRoute } from './route';
import type { SegmentSimulationConfig } from './types';

// Allow roundoff from measuring distance, calculating speeds and integrating a phase.
const PHASE_ROUNDING_TOLERANCE = 8 * Number.EPSILON;
// With unit roundoff u = EPSILON / 2, phase duration arithmetic contributes about
// 4u to the sum of positive durations, compensated summation about 2u, and the
// tick-time product about 1u. Round the budget to 8u on the cumulative clock scale.
const TIME_ROUNDING_TOLERANCE = 4 * Number.EPSILON;

export interface SpeedPhase {
  readonly startProgressMetres: number;
  readonly endProgressMetres: number;
  readonly startSpeed: number;
  readonly endSpeed: number;
  readonly durationMs: number;
  readonly rateMagnitude: number;
  // Cumulative planned time from tick zero.
  readonly endTimeMs: number;
}

export interface SpeedPhaseCursor {
  readonly index: number;
  readonly elapsedMs: number;
}

function integratePhase(phase: SpeedPhase, elapsedMs: number) {
  return calculateKinematicStep(phase.startSpeed, phase.endSpeed, phase.rateMagnitude, phase.rateMagnitude, elapsedMs);
}

export function planSpeeds(route: MeasuredRoute, config: SegmentSimulationConfig): readonly SpeedPhase[] {
  const acceleration = 2 * config.accelerationMetresPerSecondSquared;
  const braking = 2 * config.brakingDecelerationMetresPerSecondSquared;
  const caps = route.segments.map(({ speedLimitMetresPerSecond }) => speedLimitMetresPerSecond ** 2);
  const initialSpeed = config.initialSpeedMetresPerSecond;
  if (!Number.isFinite(acceleration + braking) ||
      caps.some((cap) => !Number.isFinite(cap) || cap === 0) ||
      (initialSpeed > 0 && initialSpeed ** 2 === 0)) {
    throw new RangeError('Speeds or rates exceed the numerical range of the route speed plan.');
  }

  // Work backward in squared speed: each restriction permits b * 2 * distance more at entry.
  const exitCaps: number[] = [];
  // A holding route has a zero-speed exit at the final segment.
  let entryCap = config.holding ? 0 : Infinity;
  for (let index = route.segments.length - 1; index >= 0; index -= 1) {
    const { startProgressMetres, endProgressMetres } = route.segments[index];
    const lengthMetres = endProgressMetres - startProgressMetres;
    const brakingGain = braking * lengthMetres;
    const accelerationGain = acceleration * lengthMetres;
    if (!Number.isFinite(brakingGain) || !Number.isFinite(accelerationGain) ||
        brakingGain === 0 || accelerationGain === 0) {
      throw new RangeError('Segment speed changes exceed the numerical range of the route speed plan.');
    }
    const exitCap = Math.min(caps[index], entryCap);
    exitCaps[index] = exitCap;
    entryCap = Math.min(caps[index], exitCap + brakingGain);
  }
  if (initialSpeed > route.segments[0].speedLimitMetresPerSecond || initialSpeed ** 2 > entryCap) {
    throw new RangeError('Initial speed exceeds the route limit or leaves insufficient braking distance.');
  }

  const phases: SpeedPhase[] = [];
  let startSpeed = initialSpeed;
  let entrySquared = initialSpeed ** 2;
  let startProgressMetres = 0;
  let cumulativeTimeMs = 0;
  let timeRoundingMs = 0;
  function addPhase(endProgressMetres: number, endSpeed: number) {
    const distance = endProgressMetres - startProgressMetres;
    if (distance === 0 && startSpeed === endSpeed) {
      return;
    }
    // Distance divided by mean speed avoids cancellation in (endSpeed - startSpeed) / rate.
    const durationSeconds = distance / ((startSpeed + endSpeed) / 2);
    const durationMs = durationSeconds * 1_000;
    if (!(distance > 0) || !(durationMs > 0) || !Number.isFinite(durationMs)) {
      throw new RangeError('A speed phase cannot be represented in distance and time.');
    }
    const speedChange = endSpeed - startSpeed;
    const rateLimit = speedChange >= 0
      ? config.accelerationMetresPerSecondSquared
      : config.brakingDecelerationMetresPerSecondSquared;
    const rateMagnitude = Math.min(rateLimit, Math.abs(speedChange) / durationSeconds);
    // Keep the low-order part of each addition for the next cumulative boundary.
    const adjustedDurationMs = durationMs - timeRoundingMs;
    const endTimeMs = cumulativeTimeMs + adjustedDurationMs;
    timeRoundingMs = Number.isFinite(endTimeMs) ? (endTimeMs - cumulativeTimeMs) - adjustedDurationMs : 0;
    cumulativeTimeMs = endTimeMs;
    const phase = { startProgressMetres, endProgressMetres, startSpeed, endSpeed, durationMs, rateMagnitude, endTimeMs };
    const integrated = integratePhase(phase, durationMs);
    if (!(Math.abs(integrated.speedMetresPerSecond - endSpeed) <=
          PHASE_ROUNDING_TOLERANCE * Math.max(startSpeed, endSpeed)) ||
        !(Math.abs(integrated.distanceMetres - distance) <= PHASE_ROUNDING_TOLERANCE * distance)) {
      throw new RangeError('A speed phase cannot reach its planned endpoint within the configured rate limits.');
    }
    phases.push(Object.freeze(phase));
    startProgressMetres = endProgressMetres;
    startSpeed = endSpeed;
  }

  // Work forward: accelerate to the segment cap or the intersection with the braking envelope.
  route.segments.forEach((segment, index) => {
    const { speedLimitMetresPerSecond: cap, endProgressMetres: end } = segment;
    const length = end - startProgressMetres;
    const exitSquared = exitCaps[index];
    const exitLimit = Math.min(cap, route.segments[index + 1]?.speedLimitMetresPerSecond ?? cap);
    const exitSpeed = Math.min(exitLimit, Math.sqrt(exitSquared));
    const distanceToCap = (caps[index] - entrySquared) / acceleration;
    const distanceFromCap = (caps[index] - exitSquared) / braking;

    const reachableSquared = entrySquared + acceleration * length;
    if (reachableSquared <= exitSquared) {
      addPhase(end, Math.min(exitSpeed, Math.sqrt(reachableSquared)));
      entrySquared = reachableSquared;
      return;
    }

    if (entrySquared < exitSquared + braking * length) {
      const accelerationEnd = startProgressMetres + distanceToCap;
      const brakingStart = end - distanceFromCap;
      // Round the cap crossings outward so both speed changes still have enough distance.
      const capStart = accelerationEnd - startProgressMetres < distanceToCap
        ? adjacentProgress(accelerationEnd, 1n) : accelerationEnd;
      const capEnd = brakingStart > startProgressMetres && end - brakingStart < distanceFromCap
        ? adjacentProgress(brakingStart, -1n) : brakingStart;
      if (capStart <= capEnd) {
        addPhase(capStart, cap);
        addPhase(capEnd, cap);
      } else {
        const combinedRate = acceleration + braking;
        const intersection = (exitSquared - entrySquared + braking * length) / combinedRate;
        const peakProgress = startProgressMetres + intersection;
        // An intersection can round onto a boundary. The direct phase still has to
        // pass the endpoint and rate checks in addPhase.
        if (peakProgress > startProgressMetres && peakProgress < end) {
          const peakSquared = Math.min(
            entrySquared + acceleration * (peakProgress - startProgressMetres),
            exitSquared + braking * (end - peakProgress),
          );
          const peak = Math.min(cap, Math.sqrt(peakSquared));
          addPhase(peakProgress, peak);
        }
      }
    }
    addPhase(end, exitSpeed);
    entrySquared = exitSquared;
  });
  return Object.freeze(phases);
}

// For non-negative progress, adjacent floating-point values have adjacent bit patterns.
function adjacentProgress(progress: number, direction: -1n | 1n): number {
  const bits = new DataView(new ArrayBuffer(8));
  bits.setFloat64(0, progress);
  bits.setBigUint64(0, bits.getBigUint64(0) + direction);
  return bits.getFloat64(0);
}

export function advanceSpeedPlan(
  phases: readonly SpeedPhase[],
  { index }: SpeedPhaseCursor,
  movementElapsedMs: number,
) {
  while (index < phases.length) {
    const phase = phases[index];
    const timeAfterEnd = movementElapsedMs - phase.endTimeMs;
    if (timeAfterEnd < -TIME_ROUNDING_TOLERANCE * movementElapsedMs) {
      const startTimeMs = phases[index - 1]?.endTimeMs ?? 0;
      // Recompute local time from the tick and phase anchor, including all time
      // beyond any boundaries crossed this tick.
      const elapsedMs = Math.max(0, movementElapsedMs - startTimeMs);
      const step = integratePhase(phase, elapsedMs);
      const progress = phase.startProgressMetres + step.distanceMetres;
      // Keep the outgoing segment inactive until all of this phase's time is consumed.
      return {
        progress: progress < phase.endProgressMetres ? progress : adjacentProgress(phase.endProgressMetres, -1n),
        speed: step.speedMetresPerSecond,
        phase: Object.freeze({ index, elapsedMs }),
      };
    }

    index += 1;
    // A boundary reached within roundoff advances the cursor with zero residual time.
    if (timeAfterEnd <= 0 || index === phases.length) {
      return {
        progress: phase.endProgressMetres,
        speed: phase.endSpeed,
        phase: Object.freeze({ index, elapsedMs: 0 }),
      };
    }
  }
  throw new RangeError('The speed plan has already reached the route destination.');
}
