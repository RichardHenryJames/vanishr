import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';
import type { ImageRef } from '@irl/shared';
import { api } from '@/api/client';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

/** The system photo picker (no media permission needed). `aspect` offers a crop step where the platform supports it. */
export async function pickImage(aspect?: [number, number]): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: Boolean(aspect), aspect, quality: 1, exif: false });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? { uri: asset.uri, width: asset.width, height: asset.height } : null;
}

/** Resizes to at most `maxSide`, re-encodes as JPEG (well under the 5 MB / 12 MP limits) and uploads. */
export async function uploadImage(image: PickedImage, maxSide = 1600): Promise<ImageRef> {
  let context = ImageManipulator.manipulate(image.uri);
  if (Math.max(image.width, image.height) > maxSide) {
    context = context.resize(image.width >= image.height ? { width: maxSide } : { height: maxSide });
  }
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
  const bytes = await new File(saved.uri).arrayBuffer();
  return api.uploads.image(bytes, 'image/jpeg');
}
