"""Visual-only English speech estimation on 25 fps silent MP4s."""

import json
import math
from functools import lru_cache

import cv2
import mediapipe as mp
import numpy as np
from assets import MODELS, verify

FPS = 25
TILE_W, TILE_H, COLS = 352, 176, 10
# Eyes, nose and mouth centres from the Auto-AVSR 20words mean-face template.
REFERENCE = np.array(
    [[102.074, 94.272], [156.361, 93.578], [129.004, 135.903], [129.313, 157.823]], dtype=np.float32
)


class Unreadable(ValueError):
    pass


@lru_cache(maxsize=1)
def network():
    import onnxruntime as ort

    verify("lipread_ctc.int8.onnx")
    verify("tokens.json")
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    session = ort.InferenceSession(
        str(MODELS / "lipread_ctc.int8.onnx"), options, providers=["CPUExecutionProvider"]
    )
    return session, json.loads((MODELS / "tokens.json").read_text())


def frames(path, first, count):
    movie = cv2.VideoCapture(str(path))
    try:
        if first:
            movie.set(cv2.CAP_PROP_POS_FRAMES, first)
        for _ in range(count):
            ok, img = movie.read()
            if not ok:
                raise Unreadable("The clip ended early. Shorten the selection and try again.")
            yield img
    finally:
        movie.release()


def detect(detector, img, box=None):
    h, w = img.shape[:2]
    x, y, r, b = box if box else (0, 0, w, h)
    patch = img[y:b, x:r]
    if not patch.size:
        return []
    if max(patch.shape[:2]) > 512:
        size = 512 / max(patch.shape[:2])
        patch = cv2.resize(patch, None, fx=size, fy=size)
    rgb = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(patch, cv2.COLOR_BGR2RGB))
    faces = []
    for result in detector.detect(rgb).detections:
        points = np.array(
            [(p.x * (r - x) + x, p.y * (b - y) + y) for p in result.keypoints[:4]], np.float32
        )
        if 0 <= points[3, 0] < w and 0 <= points[3, 1] < h and span(points) > 12:
            faces.append(points)
    return faces


def span(face):
    return float(np.linalg.norm(face[0] - face[1]))


def window(point, radius, w, h):
    x, y = point
    return (
        max(0, int(x - radius)),
        max(0, int(y - radius)),
        min(w, int(x + radius)),
        min(h, int(y + radius)),
    )


def track(path, first, count, target=None, anchors=(), radius=0.24):
    """Anchors are rough normalized head centers at absolute proxy frames."""
    verify("face.tflite")
    if anchors:
        if target is not None or not 0.05 <= radius <= 0.5:
            raise Unreadable("Choose either a start point or anchors with a valid crop radius.")
        times, xs, ys = np.array(sorted(anchors)).T
        if (
            len(set(times)) != len(times)
            or any(not v.is_integer() or v < first or v >= first + count for v in times)
            or any(not 0 <= v <= 1 for v in [*xs, *ys])
        ):
            raise Unreadable("Use distinct frame anchors in the span and coordinates in [0,1].")
    if target is not None and any(not 0 <= v <= 1 for v in target):
        raise Unreadable("Use a normalized speaker position in [0,1].")
    opts = mp.tasks.vision.FaceDetectorOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(MODELS / "face.tflite")),
        min_detection_confidence=0.52,
    )
    landmarks = np.full((count, 4, 2), np.nan, np.float32)
    previous = None
    gaps = 0
    with mp.tasks.vision.FaceDetector.create_from_options(opts) as detector:
        for i, img in enumerate(frames(path, first, count)):
            h, w = img.shape[:2]
            if anchors:
                # Interpolate in pixels so half-pixel ties round the same as hand-marked guides.
                center = [np.interp(first + i, times, col) for col in (xs * w, ys * h)]
                size = round(radius * min(w, h))
                x = max(0, min(w - 2 * size, round(center[0]) - size))
                y = max(0, min(h - 2 * size, round(center[1]) - size))
                # Re-detect inside a moving head box. Scale the original 320px
                # guide's eye and mouth bounds with the selected crop radius.
                patch = img[y : y + 2 * size, x : x + 2 * size]
                scale = size / 160
                candidates = []
                for p in detect(detector, patch):
                    q = p / scale
                    if 55 < q[3, 0] < 264 and 110 < q[3, 1] < 285 and 60 < q[0, 1] < 202 and span(p) > 20:
                        candidates.append(p)
                face = min(
                    candidates, key=lambda p: np.linalg.norm(p.mean(0) - [size, 0.98 * size]), default=None
                )
                if face is not None:
                    face = face + [x, y]
            elif previous is None:
                faces = detect(detector, img)
                if target is not None:
                    click = np.array(target) * (w, h)
                    for search_radius in (0.3 * min(w, h), 0.16 * min(w, h)):
                        faces.extend(detect(detector, img, window(click, search_radius, w, h)))
                    faces = [p for p in faces if np.linalg.norm(click - p.mean(0)) < 1.75 * span(p)]
                    face = min(faces, key=lambda p: np.linalg.norm(click - p.mean(0)), default=None)
                else:
                    if len(faces) > 1:
                        raise Unreadable("Multiple faces. Specify the speaker with --at X Y or --anchor.")
                    face = next(iter(faces), None)
            else:
                faces = detect(detector, img)
                size = span(previous)
                center = previous.mean(0)

                def distance(p, size=size, center=center):
                    scale = span(p) / size
                    if not 0.6 < scale < 1.65:
                        return math.inf
                    return np.linalg.norm(center - p.mean(0)) / size + abs(math.log(scale)) * 0.6

                if not faces or min(map(distance, faces)) > 0.45:
                    faces.extend(detect(detector, img, window(center, size * 3.5, w, h)))
                face = min(faces, key=distance, default=None)
                if face is not None and distance(face) > min(1.0, 0.55 + gaps * 0.09):
                    face = None
            if face is not None:
                previous = landmarks[i] = face
                gaps = 0
            else:
                gaps += 1
                if gaps > 10:
                    if previous is None:
                        raise Unreadable(
                            "No clear face found at the start. Pick the speaker or move the start to a closer frame."
                        )
                    raise Unreadable(
                        "Lost the face for over 0.4 seconds. Choose one continuous shot and click the speaker at the start."
                    )
    good = np.isfinite(landmarks[:, 0, 0])
    if anchors:
        for j in range(1, count - 1):
            mid = (landmarks[j - 1, 3] + landmarks[j + 1, 3]) / 2
            if np.linalg.norm(landmarks[j, 3] - mid) > size * (25 / 160):
                good[j] = False
    if max(np.diff(np.r_[-1, np.flatnonzero(good), count])) > 11:
        raise Unreadable("Lost the speaker. Split the shot.")
    if good.mean() < 0.8:
        raise Unreadable("Too few clear frames. Try a brighter, closer shot with the mouth visible.")
    for axis in landmarks.reshape(count, -1).T:
        axis[~good] = np.interp(np.flatnonzero(~good), np.flatnonzero(good), axis[good])
    if np.median([span(p) for p in landmarks]) < 24:
        raise Unreadable("The face is too small for a useful reading. Try a closer source.")
    return landmarks, good


def align(points, i):
    # Smooth the geometry without averaging away the head's translation.
    margin = min(6, i, len(points) - i - 1)
    stable = points[i - margin : i + margin + 1].mean(0)
    stable += points[i].mean(0) - stable.mean(0)
    matrix, _ = cv2.estimateAffinePartial2D(stable, REFERENCE, method=cv2.LMEDS)
    if matrix is None:
        raise Unreadable("Couldn’t stabilize the face. Try a shorter selection.")
    mouth = stable[3]
    matrix[:, 2] = [44, 44] - matrix[:, :2] @ mouth
    return matrix, mouth


def crop(path, first, points):
    count = len(points)
    tiles = np.zeros((math.ceil(count / COLS) * TILE_H, COLS * TILE_W), np.uint8)
    inputs = np.empty((count, 88, 88), np.uint8)
    boxes = []
    for i, img in enumerate(frames(path, first, count)):
        h, w = img.shape[:2]
        matrix, mouth = align(points, i)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        inputs[i] = cv2.warpAffine(gray, matrix, (88, 88))
        # The inspection view resolves more original pixels than the network input.
        width = 88 / np.linalg.norm(matrix[0, :2])
        boxes.append([round(float(mouth[0]) / w, 6), round(float(mouth[1]) / h, 6), round(width / w, 6)])
        matrix *= TILE_W / 88
        matrix[1, 2] -= TILE_H / 2
        x, y = i % COLS * TILE_W, i // COLS * TILE_H
        tiles[y : y + TILE_H, x : x + TILE_W] = cv2.warpAffine(gray, matrix, (TILE_W, TILE_H))
    return inputs, boxes, tiles


def words(scores, vocab):
    # Retain the time of each CTC emission before merging SentencePiece tokens.
    result = []
    new = True
    prev = None
    for t, raw in enumerate(scores.argmax(axis=1)):
        token = int(raw)
        repeat, prev = prev == token, token
        if repeat or token in (0, len(vocab) - 1):
            continue
        piece = vocab[token]
        new = new or piece.startswith("▁")
        piece = piece.lstrip("▁").replace("<unk>", "…").lower()
        if not piece:
            continue
        if new:
            result.append({"text": "", "frame": t, "last": t})
        new = False
        result[-1]["text"] += piece
        result[-1]["last"] = t
    for i, entry in enumerate(result):
        if entry["text"] in ("i", "i'm", "i've", "i'll", "i'd") or i == 0:
            entry["text"] = entry["text"].capitalize()
        t = entry["frame"]
        last = entry["last"]
        start = max(t - 6, (result[i - 1]["last"] + t + 1) // 2 if i else 0)
        end = min(
            last + 8, (result[i + 1]["frame"] + last + 1) // 2 if i + 1 < len(result) else len(scores)
        )
        entry.update(start=start, end=end)
    return result


def predict(inputs):
    model, vocab = network()
    data = (inputs.astype(np.float32) / 255 - 0.421) / 0.165

    def run(array):
        return model.run(["log_probs"], {"video": np.ascontiguousarray(array[None, None])})[0]

    normal = run(data)
    mirror = run(data[:, :, ::-1])
    combined = np.logaddexp(normal, mirror) - math.log(2)
    primary = words(combined, vocab)
    passes = [words(x, vocab) for x in (normal, mirror)]
    return primary, passes


def control(folder, second=None):
    """Each aligned copy gets two raw decodes. Never count the pooled decode as a vote."""
    rows, pooled = [], []
    for directory in [folder] + ([second] if second else []):
        combined, pair = predict(np.load(directory / "gray.npy", allow_pickle=False))
        rows.extend(pair)
        pooled.append(combined)
    for w in pooled[0]:
        w["matches"] = sum(
            any(
                k["text"].casefold() == w["text"].casefold() and abs(k["frame"] - w["frame"]) <= 4
                for k in row
            )
            for row in rows
        )
        w["repeat"] = w["matches"] == len(rows)
    return {"pooled": pooled, "passes": rows}


def stabilize(path, first, count, target, anchors, radius, dest):
    points, good = track(path, first, count, target, anchors, radius)
    inputs, boxes, tiles = crop(path, first, points)
    diffs = np.abs(np.diff(inputs[:, 30:60, 12:76].astype(np.float32), axis=0)).mean(axis=(1, 2))
    if np.percentile(diffs, 90) < 2.0:
        raise Unreadable("Too little motion for a reading. Select a speaking moment.")
    np.save(dest / "gray.npy", inputs, allow_pickle=False)
    if not cv2.imwrite(str(dest / "mouth.jpg"), tiles, [cv2.IMWRITE_JPEG_QUALITY, 92]):
        raise OSError("Could not write the mouth atlas.")
    return {
        "first": first,
        "count": count,
        "boxes": boxes,
        "measured": good.tolist(),
        "motion": np.round(np.r_[0, diffs], 2).tolist(),
        "coverage": int(good.sum()),
        "target": target,
        "anchors": anchors,
        "radius": radius,
    }, tiles
