document.getElementById("allow").addEventListener("click", async () => {
  const status = document.getElementById("status");
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    status.textContent = "✅ Microphone allowed. You can close this tab and press “Start mic” in the side panel.";
    setTimeout(() => window.close(), 2500);
  } catch (err) {
    status.textContent = "❌ Permission was not granted (" + err.name + "). Click the camera/mic icon in the address bar to allow it, then try again.";
  }
});
