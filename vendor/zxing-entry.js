import BinaryBitmap from '@zxing/library/es2015/core/BinaryBitmap.js';
import RGBLuminanceSource from '@zxing/library/es2015/core/RGBLuminanceSource.js';
import GlobalHistogramBinarizer from '@zxing/library/es2015/core/common/GlobalHistogramBinarizer.js';
import EAN13Reader from '@zxing/library/es2015/core/oned/EAN13Reader.js';
import DecodeHintType from '@zxing/library/es2015/core/DecodeHintType.js';
import NotFoundException from '@zxing/library/es2015/core/NotFoundException.js';

const reader = new EAN13Reader();
const thorough = new Map([[DecodeHintType.TRY_HARDER, true]]);
export function read(ctx, width, height, scanAllRows = false) {
  const data = ctx.getImageData(0, 0, width, height).data;
  const gray = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; p < gray.length; p++, i += 4) {
    const y = (data[i] + 2 * data[i + 1] + data[i + 2]) >> 2;
    gray[p] = y + Math.round((255 - y) * (255 - data[i + 3]) / 255);
  }
  try {
    return reader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(gray, width, height))), scanAllRows ? thorough : undefined).getText();
  } catch (err) {
    if (err instanceof NotFoundException) return '';
    throw err;
  }
}
