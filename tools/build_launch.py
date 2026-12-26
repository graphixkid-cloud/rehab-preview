#!/usr/bin/env python3
"""Makes app/assets/images/launch-empty.png for the static iOS launch screen. The Settle animation (app/src/components/launch.tsx)
starts on plain #3C6351, so the image is fully transparent and only the background color in app.json shows. It has to exist:
without an image Expo makes the launch screen white. Needs pillow."""
from pathlib import Path
from PIL import Image

Image.new('RGBA', (300, 300), (0, 0, 0, 0)).save(Path(__file__).parent.parent / 'app/assets/images/launch-empty.png')
