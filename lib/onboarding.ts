// Whether the dashboard shows "Step 3 of 3: Ready to scan".
// It depends on whether a completed scan exists, not on the newest sweep row: that row is hidden once read,
// and a later failed or cancelled scan doesn't undo results the user already has.
export function showReadyToScan(input: {
    connectedEmail: string | null | undefined;
    sweepLoaded: boolean;
    hasCompletedScan: boolean | undefined;
    scanInProgress: boolean;
}): boolean {
    if (!input.connectedEmail || !input.sweepLoaded) return false;
    if (input.scanInProgress) return false;
    return !input.hasCompletedScan;
}
