import cv2
import pickle
import numpy as np
from insightface.app import FaceAnalysis
from sklearn.metrics.pairwise import cosine_similarity

# Predefined color list (distinct colors)
COLORS = [
    (0, 255, 0),     # Green
    (0, 0, 255),     # Red
    (255, 0, 255),   # Magenta
]

# Recognize Faces and Draw Labels
def recognize_faces(image,encodings_path='2023_27_AIML1.pickle',threshold=0.45):
    # Load stored encodings
    with open(encodings_path, "rb") as f:
        data = pickle.load(f)

    known_encodings = data["encodings"]
    known_names = data["names"]

    app = FaceAnalysis(name='buffalo_l', providers=['CPUExecutionProvider'])
    app.prepare(ctx_id=-1, det_size=(640, 640)) # 0 for GPU, -1 for CPU (depending on backend)


    faces = app.get(image)
    recognized = []

    if not faces:
        print("No faces detected.")
        return image, recognized
    c=1
    for i, face in enumerate(faces):
        x1, y1, x2, y2 = map(int, face.bbox)
        embedding = face.embedding.reshape(1, -1)

        if known_encodings:
            sims = cosine_similarity(embedding, known_encodings)[0]
            max_index = np.argmax(sims)
            max_score = sims[max_index]

            if max_score >= threshold:
                name = known_names[max_index]
            else:
                name = "unknown"+str(c)
                c+=1
        else:
            name = "unknown"+str(c)
            c+=1

        # Assign different color per face
        color = COLORS[i % len(COLORS)]

        # Draw bounding box
        cv2.rectangle(image, (x1, y1), (x2, y2), color, 2)

        # Draw name vertically above face
        # text_lines = name.split(" ")
        # for idx, line in enumerate(name[::-1]):
        cv2.putText( image,name,(x1, y1),cv2.FONT_HERSHEY_SIMPLEX,0.7,color, 2)
        recognized.append(name)
    return image, recognized