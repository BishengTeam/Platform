import Taro from '@tarojs/taro'

/** 腾讯文档微信小程序 AppID（官方文档：从小程序跳转） */
const TENCENT_DOCS_APPID = 'wxd45c635d754dbf59'
/** 金数据微信小程序 AppID（官方帮助中心） */
const JINSHUJU_APPID = 'wx34b0738d0eef5f78'

export interface ExternalFormTarget {
  appId: string
  path: string
}

function parseHost(url: string): string | null {
  const matched = /^https:\/\/([a-z0-9.-]+)(?::443)?(?:[/?#]|$)/i.exec(url)
  return matched ? matched[1].toLowerCase() : null
}

/**
 * 把外部表单链接解析成「跳转其他小程序」的目标。
 * - 腾讯文档：「pages/webview/webview?url=编码后的链接」；在线文档用「pages/detail/detail」
 * - 金数据：「pages/forms/publish?token=表单token」
 * 不认识的域名返回 null，由调用方提示用户。
 */
export function resolveExternalFormTarget(rawUrl: string): ExternalFormTarget | null {
  const url = rawUrl.trim()
  if (!url) return null
  const host = parseHost(url)
  if (!host) return null

  if (host === 'docs.qq.com' || host.endsWith('.docs.qq.com')) {
    // 收集表/网页类走通用入口；在线文档才有专门的详情页路由
    const isOnlineDoc = /^https:\/\/docs\.qq\.com\/(doc|sheet|slide|pdf)\//i.test(url)
    const page = isOnlineDoc ? 'pages/detail/detail' : 'pages/webview/webview'
    return { appId: TENCENT_DOCS_APPID, path: `${page}?url=${encodeURIComponent(url)}` }
  }

  if (host === 'jinshuju.net' || host.endsWith('.jinshuju.net')) {
    const token =
      /\/f\/([A-Za-z0-9_-]+)/.exec(url)?.[1] ??
      /[?&]token=([A-Za-z0-9_-]+)/.exec(url)?.[1]
    if (!token) return null
    return { appId: JINSHUJU_APPID, path: `pages/forms/publish?token=${encodeURIComponent(token)}` }
  }

  return null
}

/** 打开外部表单；跳转其他小程序需要用户点击触发，失败时给一句提示 */
export async function openExternalForm(url: string): Promise<void> {
  const target = resolveExternalFormTarget(url)
  if (!target) {
    Taro.showToast({ title: '暂不支持打开该链接', icon: 'none' })
    return
  }
  try {
    await Taro.navigateToMiniProgram({
      appId: target.appId,
      path: target.path,
      envVersion: 'release',
    })
  } catch (reason) {
    // 用户在确认弹窗里取消，不算错误
    if (/cancel/i.test(String(reason))) return
    Taro.showToast({ title: '打开表单失败，请稍后重试', icon: 'none' })
  }
}
