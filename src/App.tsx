import React, { useState } from 'react';
import { NitoplastProvider, useNitoplast } from './context/NitoplastContext';
import { Layout } from './components/Layout';
import { DashboardView } from './views/DashboardView';
import { ClientsView } from './views/ClientsView';
import { ProductsView } from './views/ProductsView';
import { OrdersView } from './views/OrdersView';
import { InventoryView } from './views/InventoryView';
import { ProductionView } from './views/ProductionView';
import { DeliveriesView } from './views/DeliveriesView';
import { BillingView } from './views/BillingView';
import { SettingsView } from './views/SettingsView';

const NitoplastShell: React.FC = () => {
  const { activeView, setActiveView } = useNitoplast();
  const [quickNewOrder, setQuickNewOrder] = useState(false);
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);

  const handleOpenNewOrder = () => {
    setActiveView('orders');
    setQuickNewOrder(true);
  };

  const handleInspectOrder = (orderId: string) => {
    setInspectOrderId(orderId);
    setActiveView('orders');
  };

  return (
    <Layout>
      {activeView === 'dashboard' && (
        <DashboardView
          onOpenNewOrder={handleOpenNewOrder}
          onInspectOrder={handleInspectOrder}
        />
      )}
      {activeView === 'clients' && <ClientsView />}
      {activeView === 'products' && <ProductsView />}
      {activeView === 'orders' && (
        <OrdersView
          externalCreateOpen={quickNewOrder}
          onExternalCreateClose={() => setQuickNewOrder(false)}
          externalInspectOrderId={inspectOrderId}
          onExternalInspectClear={() => setInspectOrderId(null)}
        />
      )}
      {activeView === 'inventory' && <InventoryView />}
      {activeView === 'production' && <ProductionView />}
      {activeView === 'deliveries' && <DeliveriesView />}
      {activeView === 'billing' && <BillingView />}
      {activeView === 'settings' && <SettingsView />}
    </Layout>
  );
};

export default function App() {
  return (
    <NitoplastProvider>
      <NitoplastShell />
    </NitoplastProvider>
  );
}
