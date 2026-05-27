import 'react-native-gesture-handler'
import { registerRootComponent } from 'expo'

import './src/tasks/shiftLocationTask'
import './src/tasks/shiftGeofenceTask'
import App from './App'

registerRootComponent(App)
