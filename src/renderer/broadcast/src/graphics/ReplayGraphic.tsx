import { messages } from '../../../../shared/messages'

export function ReplayGraphic() {
  return (
    <div className="bc-replay">
      <span className="bc-replay-dot" />
      {messages.broadcast.replay}
    </div>
  )
}
