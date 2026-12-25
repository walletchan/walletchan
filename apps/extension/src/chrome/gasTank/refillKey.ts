export const WITHDRAWAL_ALARM = "tank-withdrawal-recovery";
export const REFILL_PREFIX = "gas-tank-refill:";
export const refillKey = (tank: string) => REFILL_PREFIX + tank.toLowerCase();
export const REFILL_ALARM_MINUTES = 0.5;
