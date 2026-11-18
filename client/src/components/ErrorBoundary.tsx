import { Component, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from './ui/button';
import { SupportSummary } from './SupportSummary';
export interface ErrorBoundaryProps { children: ReactNode; resetKey?: unknown; onReset?: () => void; fallbackMode?: 'global' | 'section'; onContact?: () => void }
interface State { hasError: boolean }
class ErrorBoundary extends Component<ErrorBoundaryProps, State> {
  state: State = { hasError: false };
  static getDerivedStateFromError(): State { return { hasError: true }; }
  componentDidUpdate(previous: ErrorBoundaryProps) { if (this.state.hasError && previous.resetKey !== this.props.resetKey) this.setState({ hasError: false }); }
  reset = () => { this.props.onReset?.(); this.setState({ hasError: false }); };
  render() {
    if (!this.state.hasError) return this.props.children;
    const section = this.props.fallbackMode === 'section';
    return <section role="alert" className={`${section ? '' : 'min-h-screen'} flex items-center justify-center bg-background p-6 text-sm leading-6`}>
      <div className="w-full max-w-xl space-y-4"><AlertTriangle className="text-destructive" aria-hidden="true" />
        <h2 className="text-xl font-semibold">{section ? '這個區塊暫時無法顯示' : '畫面暫時無法顯示'}</h2>
        <p>{section ? '您仍可使用其他區塊，或重新讀取這項資料。' : '請返回首頁或重新開啟頁面；尚未保存的內容可能需要重新填寫。'}</p>
        <div className="flex flex-wrap gap-2">{section ? <Button onClick={this.reset}>重新顯示區塊</Button> : <><Button onClick={() => window.location.reload()}>重新開啟頁面</Button><Button asChild variant="outline"><a href="/">返回首頁</a></Button></>}
          <Button asChild variant="outline"><a href="https://lin.ee/Z7Tv87f" target="_blank" rel="noopener noreferrer">開啟 LINE 客服</a></Button>
          {this.props.onContact && <Button variant="outline" onClick={this.props.onContact}>聯絡客服</Button>}
        </div>
        {!section && <SupportSummary screenLabel="畫面操作" />}
      </div>
    </section>;
  }
}
export default ErrorBoundary;
