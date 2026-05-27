import { Platform } from 'react-native'
import type { Notification } from 'expo-notifications'
import * as Notifications from 'expo-notifications'

export const CHANNEL_SHIFT_STATUS = 'shift-status'
export const CHANNEL_ROUTING = 'routing-routing'

export const CATEGORY_DROP_OFF = 'ROUTING_DROP_OFF'
export const ACTION_DROP_OFF = 'DROP_OFF'

function isDropOffPromptNotification(n: Notification): boolean {
  const data = n.request.content.data as { action?: string } | undefined
  return (
    n.request.content.categoryIdentifier === CATEGORY_DROP_OFF ||
    data?.action === ACTION_DROP_OFF
  )
}

function isShiftStatusNotification(n: Notification): boolean {
  const title = n.request.content.title
  return title === 'Shift started' || title === 'Shift ended'
}

/** Remove arrival / drop-off prompts from the system tray (especially important on Android). */
export async function dismissDropOffPromptNotifications(
  triggeredBy?: Notification,
): Promise<void> {
  const ids = new Set<string>()
  if (triggeredBy?.request.identifier) {
    ids.add(triggeredBy.request.identifier)
  }
  try {
    const presented = await Notifications.getPresentedNotificationsAsync()
    for (const n of presented) {
      if (isDropOffPromptNotification(n)) {
        ids.add(n.request.identifier)
      }
    }
  } catch {
    // older Android or transient errors — still dismiss triggered notification id if any
  }
  for (const id of ids) {
    try {
      await Notifications.dismissNotificationAsync(id)
    } catch {
      // ignore per-id failures
    }
  }
}

/** Remove shift status notifications (shift started/ended). */
export async function dismissShiftStatusNotifications(): Promise<void> {
  const ids = new Set<string>()
  try {
    const presented = await Notifications.getPresentedNotificationsAsync()
    for (const n of presented) {
      if (isShiftStatusNotification(n)) {
        ids.add(n.request.identifier)
      }
    }
  } catch {
    // older Android or transient errors — ignore
  }
  for (const id of ids) {
    try {
      await Notifications.dismissNotificationAsync(id)
    } catch {
      // ignore per-id failures
    }
  }
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
})

export async function ensureNotificationSetup(): Promise<void> {
  const existing = await Notifications.getPermissionsAsync()
  if (!existing.granted) {
    await Notifications.requestPermissionsAsync()
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_SHIFT_STATUS, {
      name: 'Shift status',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
    })
    await Notifications.setNotificationChannelAsync(CHANNEL_ROUTING, {
      name: 'Routing',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    })
  }

  await Notifications.setNotificationCategoryAsync(CATEGORY_DROP_OFF, [
    {
      identifier: ACTION_DROP_OFF,
      buttonTitle: 'Patient dropped off',
      options: { opensAppToForeground: false },
    },
  ])
}

export async function notifyShiftTrackingStarted(): Promise<void> {
  await dismissShiftStatusNotifications()
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Shift started',
      body: 'Location tracking is on for this shift.',
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_SHIFT_STATUS } : {}),
    },
    trigger: null,
  })
}

export async function notifyShiftTrackingEnded(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Shift ended',
      body: 'Location tracking has stopped.',
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_SHIFT_STATUS } : {}),
    },
    trigger: null,
  })
}

export async function notifyBackgroundLocationReminder(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Background location',
      body: 'Allow “Always” location so routER can track your shift when the app is in the background.',
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_SHIFT_STATUS } : {}),
    },
    trigger: null,
  })
}

export async function notifyForegroundOnlyLocationMode(): Promise<void> {
  await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Limited location tracking',
      body: 'routER is using foreground-only location. Enable Always location permission for full background tracking.',
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_SHIFT_STATUS } : {}),
    },
    trigger: null,
  })
}

export async function scheduleDropOffPrompt(routeId: string): Promise<string | undefined> {
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Arrived at hospital',
      body: 'Tap an action to record patient drop-off when finished.',
      categoryIdentifier: CATEGORY_DROP_OFF,
      data: { routeId, action: ACTION_DROP_OFF },
      ...(Platform.OS === 'android'
        ? {
            channelId: CHANNEL_ROUTING,
            priority: Notifications.AndroidNotificationPriority.MAX,
          }
        : {}),
    },
    trigger: null,
  })
  return id
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync()
}

export async function dismissAllPresentedNotifications(): Promise<void> {
  await Notifications.dismissAllNotificationsAsync()
}
