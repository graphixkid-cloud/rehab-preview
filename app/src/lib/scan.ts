// Getting sheet photos: the phone's document scanner (Apple's on iPhone, Google's on Android; finds the page edges, flattens it, any number of pages),
// or photos the patient already took. Each page is shrunk before upload so it stays well under the server's 5 MB.
import { CameraView } from 'expo-camera';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import type { SheetImage } from './api';

export type Page = { uri: string; image: SheetImage };

async function prepare(uri: string): Promise<Page> {
  const ref = await ImageManipulator.manipulate(uri).resize({ width: 1600 }).renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: true });
  return { uri: out.uri, image: { mediaType: 'image/jpeg', data: out.base64! } };
}

export const canScan = () => CameraView.isDocumentScannerAvailable;

/** Opens the document scanner. Returns [] when the patient cancels. */
export async function scanPages(): Promise<Page[]> {
  const res = await CameraView.scanDocumentAsync({ quality: 0.9 });
  if (!res?.pages.length) return [];
  return Promise.all(res.pages.slice(0, 4).map(prepare));
}

export async function pickPhotos(limit: number): Promise<Page[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    selectionLimit: limit,
    orderedSelection: true,
    quality: 1,
  });
  if (res.canceled) return [];
  return Promise.all(res.assets.slice(0, limit).map((a) => prepare(a.uri)));
}
