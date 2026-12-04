import { Button, View } from '@tarojs/components'
import styles from './index.module.scss'

type PhoneNumberEvent = {
  detail: { encryptedData?: string; iv?: string; errMsg?: string }
}

interface Props {
  decrypting: boolean
  handleGetPhoneNumber: (event: PhoneNumberEvent) => Promise<string | null>
  onPhone: (phone: string) => void
  label?: string
  disabled?: boolean
}

export function PhoneAuthButton({
  decrypting,
  handleGetPhoneNumber,
  onPhone,
  label = '微信一键授权手机号',
  disabled = false,
}: Props) {
  return (
    <View className={styles.row}>
      <Button
        className={styles.button}
        openType='getPhoneNumber'
        disabled={disabled || decrypting}
        onGetPhoneNumber={async event => {
          const phone = await handleGetPhoneNumber(event)
          if (phone) onPhone(phone)
        }}
      >
        {decrypting ? '授权中…' : label}
      </Button>
    </View>
  )
}
