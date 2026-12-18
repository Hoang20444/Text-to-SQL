import sys
from pathlib import Path

FILE_SERVICE_DIR = str(Path(__file__).resolve().parents[1])
if FILE_SERVICE_DIR not in sys.path:
    sys.path.insert(0, FILE_SERVICE_DIR)
