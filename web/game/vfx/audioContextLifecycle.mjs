export function resumeAudioContext(context, onClosed) {
  if (context.state === "closed") {
    onClosed();
    return false;
  }

  if (context.state === "suspended") {
    context.resume().catch(error => {
      if (context.state === "closed") {
        onClosed();
        return;
      }

      console.warn("PVZ status effect audio could not resume.", error);
    });
  }

  return true;
}
