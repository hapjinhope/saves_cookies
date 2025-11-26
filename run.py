import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def main():
  try:
    subprocess.run(["node", "capture-cookies.js"], cwd=ROOT, check=True)
  except subprocess.CalledProcessError as exc:
    sys.exit(exc.returncode)

if __name__ == "__main__":
  main()
