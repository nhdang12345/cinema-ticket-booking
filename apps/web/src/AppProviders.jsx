import { StrictMode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/features/auth/AuthContext.jsx';

export default function AppProviders({ client, children }) {
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <AuthProvider>
          {children}
          <Toaster richColors closeButton position="bottom-left" />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>
  );
}
