/** Attach a local MediaStream to the preview and report playback/track failures.
 * @param {HTMLVideoElement} video
 * @param {MediaStream} stream
 * @param {(message: string) => void} report
 */
export function attachCameraPreview(video, stream, report = () => {}) {
  if (!video || !stream) return () => {};
  let active = true;
  const reportActive = (message) => { if (active) report(message); };

  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.srcObject = stream;

  const track = stream.getVideoTracks?.()[0];
  if (!track || track.readyState !== "live") {
    reportActive("The camera track is not active. Turn the camera off and on again.");
  }

  const inspectFrames = () => {
    if (track?.muted) {
      reportActive("The camera track is muted. Check the camera privacy switch.");
    } else if (!track || track.readyState !== "live") {
      reportActive("The camera track is not active. Turn the camera off and on again.");
    } else if (video.readyState < 2) {
      reportActive("Camera connected; waiting for video frames…");
    } else if (!video.videoWidth || !video.videoHeight) {
      reportActive("Camera is playing but has not provided a video frame yet.");
    } else {
      reportActive("");
    }
  };
  const onMuted = () => reportActive("The camera track is muted. Check the camera privacy switch.");
  const onUnmuted = inspectFrames;
  const onError = () => reportActive("The camera preview encountered a playback error. Turn the camera off and on again.");

  video.addEventListener("loadedmetadata", inspectFrames);
  video.addEventListener("loadeddata", inspectFrames);
  video.addEventListener("playing", inspectFrames);
  video.addEventListener("error", onError);
  track?.addEventListener?.("mute", onMuted);
  track?.addEventListener?.("unmute", onUnmuted);
  // A camera can already be muted before this preview effect attaches, so there may be no future event.
  inspectFrames();

  try {
    const playback = video.play();
    playback?.catch?.((error) => {
      if (!active) return;
      const reason = error instanceof Error ? error.name : "PlaybackError";
      reportActive(`Camera is connected, but preview playback was blocked (${reason}). Check browser autoplay or camera permissions.`);
    });
  } catch (error) {
    const reason = error instanceof Error ? error.name : "PlaybackError";
    reportActive(`Camera is connected, but preview playback failed (${reason}).`);
  }

  return () => {
    active = false;
    video.removeEventListener("loadedmetadata", inspectFrames);
    video.removeEventListener("loadeddata", inspectFrames);
    video.removeEventListener("playing", inspectFrames);
    video.removeEventListener("error", onError);
    track?.removeEventListener?.("mute", onMuted);
    track?.removeEventListener?.("unmute", onUnmuted);
    video.pause();
    if (video.srcObject === stream) video.srcObject = null;
  };
}
