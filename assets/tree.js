// Trained on 32 annotated images from Akshay K. Burusa's Tomato Greenhouse Dataset.
// https://github.com/akshaykburusa/tomato_greenhouse_dataset • CC BY 4.0
// https://creativecommons.org/licenses/by/4.0/
// Leaf values are training proportions for red-dominant pixels. They don't
// measure the confidence of a fruit count, disease diagnosis or plant score.
function tomatoColorScore(r, g, b) {
  if (r - b < 34) {
    if ((r - g) / (r + g + 1) < 0.16) {
      if ((g - b) / (g + b + 1) < 0.47) {
        if ((r - b) / (r + b + 1) < 0.07) {
          return 0.0147;
        }
        return 0.1129;
      }
      return 0.8382;
    }
    if (b < 27) {
      return 0.2165;
    }
    if (g - b < -8) {
      return 0.2442;
    }
    return 0.7701;
  }
  if ((r - b) / (r + b + 1) < 0.34) {
    if (g - b < 37) {
      if ((r - g) / (r + g + 1) < 0.2) {
        return 0.3709;
      }
      return 0.6562;
    }
    if (r - b < 49) {
      return 0.6032;
    }
    return 0.8067;
  }
  if ((r - b) / (r + b + 1) < 0.5) {
    if (g - b < 40) {
      return 0.7446;
    }
    return 0.8731;
  }
  if (g - b < 74) {
    return 0.9444;
  }
  return 0.1842;
}

// Keep saturated reds and use the tree to recover lower-contrast candidates.
// Region shape and nearby foliage are checked separately in vision.js.
export function isTomatoPixel(r, g, b) {
  if (r <= 80 || r <= g * 1.34 || r <= b * 1.55) return false;
  if (r > 90 && r > g * 1.54 && r - g > 48) return true;
  return tomatoColorScore(r, g, b) > 0.8;
}
