import { ErrorHandler, Injectable } from '@angular/core'
import { HttpErrorResponse } from '@angular/common/http'
import { toast } from '@spartan-ng/brain/sonner'

@Injectable()
export class GlobalErrorHandler extends ErrorHandler {
  override handleError(error: unknown): void {
    super.handleError(error)
    if (!(error instanceof HttpErrorResponse)) toast.error('An unexpected error occurred.')
  }
}
