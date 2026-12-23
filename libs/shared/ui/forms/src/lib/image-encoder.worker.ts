import { encodeCroppedImage, type CropEncodeOptions, type CroppedImage } from './image-codec'
import type { CropRect } from './image-crop'

export interface ImageEncodeRequest {
  readonly id: number
  readonly source: string
  readonly crop: CropRect
  readonly options: CropEncodeOptions
}

export interface ImageEncodeResponse {
  readonly id: number
  readonly result?: CroppedImage
  readonly error?: string
}

interface WorkerScope {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<ImageEncodeRequest>) => void,
  ): void
  postMessage(message: ImageEncodeResponse): void
}

const scope = globalThis as unknown as WorkerScope

scope.addEventListener('message', event => {
  const request = event.data
  void encodeCroppedImage(request.source, request.crop, request.options)
    .then(result => scope.postMessage({ id: request.id, result }))
    .catch((error: unknown) =>
      scope.postMessage({
        id: request.id,
        error: error instanceof Error ? error.message : 'The image could not be encoded.',
      }),
    )
})
