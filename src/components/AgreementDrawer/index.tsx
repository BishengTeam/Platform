import { useEffect, useMemo, useState } from 'react'
import { RichText, ScrollView, Text, View } from '@tarojs/components'
import { Popup } from '@nutui/nutui-react-taro'
import Taro from '@tarojs/taro'
import { Button } from '@/components/Button'
import { AgreementCheckbox } from '@/components/AgreementCheckbox'
import { STRINGS } from '@/constants/strings'
import { acceptAgreements, getAgreementTemplate } from '@/services/agreementService'
import type { AgreementTemplate, AgreementType } from '@/services/agreementService'
import { normalizeAgreementHtml } from '@/utils/agreementHtml'
import styles from './index.module.scss'

const TYPE_TITLES: Partial<Record<AgreementType, string>> = {
  identity_auth: STRINGS.AGREEMENT_TYPE_IDENTITY_AUTH,
  cert_registration: STRINGS.AGREEMENT_TYPE_CERT_REGISTRATION,
}

export default function AgreementDrawer({
  open,
  type = 'cert_registration',
  onClose,
  onSigned,
}: {
  open: boolean
  type?: AgreementType
  onClose: () => void
  onSigned?: () => void
}) {
  const [template, setTemplate] = useState<AgreementTemplate | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    setFailed(false)
    setAgreed(false)
    getAgreementTemplate(type)
      .then(value => { if (active) setTemplate(value) })
      .catch(() => { if (active) { setTemplate(null); setFailed(true) } })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open, type])

  const tableWidthPx = useMemo(() => {
    try {
      const info = Taro.getWindowInfo?.() ?? Taro.getSystemInfoSync()
      return Math.max(180, Math.floor(info.windowWidth * 0.92 - 56))
    } catch {
      return 300
    }
  }, [open])

  const handleSign = async () => {
    if (!template || !agreed || submitting) return
    setSubmitting(true)
    try {
      await acceptAgreements([{ type, version: template.version }])
      Taro.showToast({ title: STRINGS.AGREEMENT_SIGN_SUCCESS, icon: 'success' })
      onSigned?.()
      onClose()
    } catch (reason) {
      Taro.showToast({
        title: reason instanceof Error ? reason.message : STRINGS.AGREEMENT_SIGN_FAILED,
        icon: 'none',
        duration: 3000,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const title = template?.title || TYPE_TITLES[type] || STRINGS.AGREEMENT_TITLE_FALLBACK

  return (
    <Popup
      visible={open}
      position='right'
      round
      onClose={onClose}
      style={{ width: '92vw', height: '100vh' }}
    >
      <View className={styles.drawer}>
        <View className={styles.header}>
          <Text className={styles.title}>{title}</Text>
          <Text className={styles.close} onClick={onClose}>关闭</Text>
        </View>
        <ScrollView scrollY className={styles.body}>
          <View className={styles.contentWrap}>
            {loading || failed ? (
              <View className={styles.status}>
                <Text>{loading ? STRINGS.AGREEMENT_LOADING : STRINGS.AGREEMENT_NOT_CONFIGURED}</Text>
              </View>
            ) : template ? (
              <View className={styles.card}>
                <Text className={styles.version}>{STRINGS.AGREEMENT_VERSION} v{template.version}</Text>
                <RichText className={styles.content} nodes={normalizeAgreementHtml(template.content, { tableWidthPx })} />
              </View>
            ) : null}
          </View>
        </ScrollView>
        {!loading && !failed && template && (
          <View className={styles.footer}>
            <AgreementCheckbox agreed={agreed} onChange={setAgreed}>
              {STRINGS.AGREEMENT_SIGN_AGREE}
            </AgreementCheckbox>
            <Button disabled={!agreed || submitting} loading={submitting} onClick={handleSign}>
              {STRINGS.AGREEMENT_SIGN_SUBMIT}
            </Button>
          </View>
        )}
      </View>
    </Popup>
  )
}
