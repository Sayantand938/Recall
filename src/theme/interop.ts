import { cssInterop } from 'nativewind';
import { SafeAreaView } from 'react-native-safe-area-context';

// Third-party components silently ignore className until registered here.
cssInterop(SafeAreaView, { className: 'style' });
