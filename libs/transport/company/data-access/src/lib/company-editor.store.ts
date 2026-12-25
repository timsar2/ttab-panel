import { DestroyRef, inject } from '@angular/core'
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals'
import { SessionStore } from '@org/auth-data-access'
import { TransportError, normalizeTransportError } from '@org/transport-http'
import { Subscription, forkJoin, of } from 'rxjs'
import { CompanyApi } from './company-api'
import { CompanyLookup, CompanyLookupsApi } from './company-lookups-api'
import { CompanyDetail } from './company.models'
import { CompanyDraft, CompanyLogoUpload, companyWrite } from './company-write.models'

const empty: readonly CompanyLookup[] = []

export const CompanyEditorStore = signalStore(
  withState({
    original: null as CompanyDetail | null,
    status: 'idle' as 'idle' | 'loading' | 'ready' | 'missing' | 'error',
    types: empty,
    error: null as TransportError | null,
    saving: false,
    saved: false,
    revision: 0,
  }),
  withMethods(store => {
    const api = inject(CompanyApi)
    const lookups = inject(CompanyLookupsApi)
    const session = inject(SessionStore)
    let read: Subscription | undefined
    let write: Subscription | undefined
    let epoch = 0
    let revision = 0
    const clear = () => {
      epoch++
      read?.unsubscribe()
      write?.unsubscribe()
      patchState(store, {
        original: null,
        status: 'idle',
        types: empty,
        error: null,
        saving: false,
        saved: false,
        revision: ++revision,
      })
    }
    const changes = session.changes$.subscribe(clear)
    inject(DestroyRef).onDestroy(() => {
      clear()
      changes.unsubscribe()
    })
    return {
      clear,
      load(id: number | null) {
        clear()
        if (!session.user()) return
        const current = epoch
        patchState(store, { status: 'loading' })
        try {
          // The province and city lookups belong to the reusable location field, which loads
          // them itself from the version neutral geography API.
          read = forkJoin({
            types: lookups.types(),
            original: id === null ? of(null) : api.detail(id),
          }).subscribe({
            next: result => {
              if (current === epoch)
                patchState(store, {
                  ...result,
                  status: id !== null && result.original === null ? 'missing' : 'ready',
                  revision: ++revision,
                })
            },
            error: error => {
              if (current === epoch)
                patchState(store, { status: 'error', error: normalizeTransportError(error) })
            },
          })
        } catch (error) {
          patchState(store, { status: 'error', error: normalizeTransportError(error) })
        }
      },
      save(draft: CompanyDraft, logo: CompanyLogoUpload | null = null) {
        if (store.saving() || store.status() !== 'ready' || !session.user()) return
        const current = epoch
        try {
          const body = companyWrite(draft, store.original(), logo)
          patchState(store, { saving: true, saved: false, error: null })
          write = api.save(body).subscribe({
            next: original => {
              if (current === epoch)
                patchState(store, { original, saving: false, saved: true, revision: ++revision })
            },
            error: error => {
              if (current === epoch)
                patchState(store, { saving: false, error: normalizeTransportError(error) })
            },
          })
        } catch (error) {
          patchState(store, { saving: false, saved: false, error: normalizeTransportError(error) })
        }
      },
    }
  }),
)
