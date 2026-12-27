import { app } from 'electron'

export const is = {
  // Never in the installed app, or an environment variable could make it load other pages.
  get dev(): boolean {
    return !app.isPackaged && (process.env.NODE_ENV === 'development' || !!process.env['ELECTRON_RENDERER_URL'])
  }
}
