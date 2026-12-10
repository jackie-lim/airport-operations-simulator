function integratePerSecondRate(rate: number, durationMs: number): number {
  // Multiply before converting to protect tiny steps. Scale the rate first
  // if the intermediate product overflows.
  const unscaled = durationMs * rate;
  return Number.isFinite(unscaled) ? unscaled / 1_000 : durationMs * (rate / 1_000);
}

// Speeds are non-negative, both rate magnitudes and the tick duration are
// positive, and all inputs have been checked for finiteness by the engine.
export function calculateKinematicStep(
  currentSpeedMetresPerSecond: number,
  targetSpeedMetresPerSecond: number,
  accelerationMetresPerSecondSquared: number,
  brakingDecelerationMetresPerSecondSquared: number,
  durationMs: number,
): { speedMetresPerSecond: number; distanceMetres: number } {
  const speedDifference = targetSpeedMetresPerSecond - currentSpeedMetresPerSecond;
  if (speedDifference === 0) {
    return {
      speedMetresPerSecond: currentSpeedMetresPerSecond,
      distanceMetres: integratePerSecondRate(currentSpeedMetresPerSecond, durationMs),
    };
  }

  const acceleration = speedDifference > 0
    ? accelerationMetresPerSecondSquared
    : -brakingDecelerationMetresPerSecondSquared;
  const fullTickSpeedChange = integratePerSecondRate(acceleration, durationMs);

  // Distance during a constant-acceleration phase is (v + 0.5 * a * t) * t.
  if (Math.abs(fullTickSpeedChange) < Math.abs(speedDifference)) {
    return {
      speedMetresPerSecond: currentSpeedMetresPerSecond + fullTickSpeedChange,
      distanceMetres: integratePerSecondRate(currentSpeedMetresPerSecond + fullTickSpeedChange / 2, durationMs),
    };
  }

  const tickSeconds = durationMs / 1_000;
  const secondsToTarget = Math.min(speedDifference / acceleration, tickSeconds);
  const targetSpeed = Math.max(0, targetSpeedMetresPerSecond);
  const changingSpeedDistance = (currentSpeedMetresPerSecond + speedDifference / 2) * secondsToTarget;
  const constantSpeedDistance = targetSpeed * (tickSeconds - secondsToTarget);
  return {
    speedMetresPerSecond: targetSpeed,
    distanceMetres: changingSpeedDistance + constantSpeedDistance,
  };
}
