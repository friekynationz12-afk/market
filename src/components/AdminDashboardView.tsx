
import { useMemo, useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowLeft, ArrowUpRight, BarChart3,
  Bell, CheckCircle2, ChevronDown, CircleDollarSign, ClipboardList,
  CreditCard, Download, Eye, LayoutDashboard, LogOut, Menu,
  Package, Search, Settings, ShieldCheck, ShoppingBag, Store,
  Users, Wallet, X, Ban
} from 'lucide-react';

interface AdminDashboardViewProps {
  adminUid: string;
  onBack: () => void;
  onDataChanged: () => void;
}

type Section =
  | 'Overview'
  | 'Users'
  | 'Sellers'
  | 'Products'
  | 'Orders'
  | 'Payments'
  | 'Subscriptions'
  | 'Reports'
  | 'Settings';

const navigation: { name: Section; icon: any }[] = [
  { name: 'Overview', icon: LayoutDashboard },
  { name: 'Users', icon: Users },
  { name: 'Sellers', icon: Store },
  { name: 'Products', icon: Package },
  { name: 'Orders', icon: ShoppingBag },
  { name: 'Payments', icon: Wallet },
  { name: 'Subscriptions', icon: CreditCard },
  { name: 'Reports', icon: BarChart3 },
  { name: 'Settings', icon: Settings },
];

const money = (value: number) =>
  `UGX ${value.toLocaleString('en-US')}`;

export function AdminDashboardView({
  adminUid,
  onBack,
  onDataChanged,
}: AdminDashboardViewProps) {
  const [section, setSection] = useState<Section>('Overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('Last 30 days');

  const adminName = 'Marketplace Administrator';

  const stats = [
    { label: 'Total users', value: '—', icon: Users, color: 'blue', change: 'Live data pending' },
    { label: 'Active sellers', value: '—', icon: Store, color: 'orange', change: 'Live data pending' },
    { label: 'Products listed', value: '—', icon: Package, color: 'purple', change: 'Live data pending' },
    { label: 'Total orders', value: '—', icon: ShoppingBag, color: 'green', change: 'Live data pending' },
  ];

  const filteredNavigation = useMemo(
    () => navigation.filter(item =>
      item.name.toLowerCase().includes(search.toLowerCase())
    ),
    [search]
  );

  const changeSection = (name: Section) => {
    setSection(name);
    setSidebarOpen(false);
    setSearch('');
  };

  const heading: Record<Section, string> = {
    Overview: 'Marketplace overview',
    Users: 'Customer management',
    Sellers: 'Seller management',
    Products: 'Product management',
    Orders: 'Order management',
    Payments: 'Payments centre',
    Subscriptions: 'Seller subscriptions',
    Reports: 'Business reports',
    Settings: 'Marketplace settings',
  };

  const descriptions: Record<Section, string> = {
    Overview: 'Monitor your entire Kisakye marketplace.',
    Users: 'Review and manage registered customer accounts.',
    Sellers: 'Manage seller accounts and shop activity.',
    Products: 'Review marketplace listings and product information.',
    Orders: 'Monitor customer orders and order progress.',
    Payments: 'Monitor payment transactions and wallet activity.',
    Subscriptions: 'Manage seller subscription plans and renewals.',
    Reports: 'Review marketplace performance and revenue.',
    Settings: 'Manage marketplace administration and security.',
  };

  const EmptyState = ({ label }: { label: string }) => (
    <div className="flex flex-col items-center justify-center px-5 py-16 text-center">
      <div className="mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-blue-50 text-[#073B74]">
        <ClipboardList size={29} />
      </div>
      <h3 className="text-base font-bold text-slate-800">{label}</h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
        No records are available in this view yet. Connect this section to
        your marketplace database to display and manage live records.
      </p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-800">
      <div className="flex min-h-screen">

        {sidebarOpen && (
          <button
            aria-label="Close navigation"
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          />
        )}

        <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-[#073B74] text-white transition-transform lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}>
          <div className="flex h-20 items-center justify-between border-b border-white/10 px-6">
            <div>
              <h1 className="text-xl font-black tracking-wide">
                KISAKYE<span className="text-[#FF7900]">.</span>
              </h1>
              <p className="mt-0.5 text-[10px] font-bold tracking-[0.2em] text-blue-200">
                ADMIN CONTROL CENTRE
              </p>
            </div>
            <button onClick={() => setSidebarOpen(false)} className="lg:hidden">
              <X size={22} />
            </button>
          </div>

          <div className="mx-4 mt-6 rounded-2xl bg-white/10 p-4">
            <div className="flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-xl bg-[#FF7900]">
                <ShieldCheck size={23} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{adminName}</p>
                <p className="mt-1 text-xs text-blue-200">Administrator</p>
              </div>
            </div>
          </div>

          <div className="px-6 pb-2 pt-7 text-[10px] font-bold uppercase tracking-[0.2em] text-blue-200">
            Main menu
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto px-4 pb-5">
            {navigation.map(({ name, icon: Icon }) => (
              <button
                key={name}
                onClick={() => changeSection(name)}
                className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-semibold transition ${
                  section === name
                    ? 'bg-[#FF7900] text-white shadow-lg'
                    : 'text-blue-100 hover:bg-white/10'
                }`}
              >
                <Icon size={19} />
                {name}
                {section === name && (
                  <span className="ml-auto h-2 w-2 rounded-full bg-white" />
                )}
              </button>
            ))}
          </nav>

          <div className="border-t border-white/10 p-4">
            <button
              onClick={onBack}
              className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-blue-100 transition hover:bg-white/10"
            >
              <ArrowLeft size={19} />
              Back to marketplace
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex h-20 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-7">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setSidebarOpen(true)}
                className="rounded-xl border border-slate-200 p-2 lg:hidden"
              >
                <Menu size={21} />
              </button>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Kisakye Administration
                </p>
                <p className="hidden text-xs text-slate-500 sm:block">
                  Manage your digital marketplace
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden rounded-full bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700 sm:inline-flex">
                <span className="mr-2 mt-1 h-2 w-2 rounded-full bg-green-500" />
                Admin area
              </span>
              <button
                onClick={onBack}
                title="Return to marketplace"
                className="rounded-xl border border-slate-200 p-2.5 text-slate-600 hover:bg-slate-50"
              >
                <LogOut size={19} />
              </button>
            </div>
          </header>

          <div className="mx-auto max-w-[1500px] p-4 sm:p-7">
            <div className="mb-7 flex flex-col justify-between gap-4 md:flex-row md:items-center">
              <div>
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-400">
                  <span>Admin</span>
                  <span>/</span>
                  <span className="text-[#FF7900]">{section}</span>
                </div>
                <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
                  {heading[section]}
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {descriptions[section]}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={period}
                  onChange={e => setPeriod(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold outline-none focus:border-[#073B74]"
                >
                  <option>Last 7 days</option>
                  <option>Last 30 days</option>
                  <option>Last 90 days</option>
                  <option>This year</option>
                </select>
                <button
                  onClick={onDataChanged}
                  className="flex items-center gap-2 rounded-xl bg-[#073B74] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900"
                >
                  <Activity size={17} />
                  Refresh
                </button>
              </div>
            </div>

            {section === 'Overview' && (
              <>
                <div className="mb-7 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {stats.map(({ label, value, icon: Icon, color, change }) => (
                    <div key={label} className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
                      <div className="flex items-center justify-between">
                        <div className={`grid h-12 w-12 place-items-center rounded-xl ${
                          color === 'orange' ? 'bg-orange-50 text-orange-600' :
                          color === 'purple' ? 'bg-purple-50 text-purple-600' :
                          color === 'green' ? 'bg-green-50 text-green-600' :
                          'bg-blue-50 text-[#073B74]'
                        }`}>
                          <Icon size={23} />
                        </div>
                        <span className="text-xs font-semibold text-slate-400">Marketplace</span>
                      </div>
                      <p className="mt-5 text-sm font-semibold text-slate-500">{label}</p>
                      <p className="mt-1 text-3xl font-black text-slate-900">{value}</p>
                      <p className="mt-2 text-xs text-slate-400">{change}</p>
                    </div>
                  ))}
                </div>

                <div className="mb-7 grid grid-cols-1 gap-5 xl:grid-cols-3">
                  <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm xl:col-span-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="font-bold text-slate-900">Revenue overview</h3>
                        <p className="mt-1 text-xs text-slate-500">{period}</p>
                      </div>
                      <CircleDollarSign className="text-[#FF7900]" size={25} />
                    </div>
                    <div className="flex min-h-56 flex-col items-center justify-center text-center">
                      <BarChart3 size={42} className="text-slate-300" />
                      <p className="mt-3 text-sm font-semibold text-slate-600">
                        Revenue analytics will appear here
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        Live transaction data is not connected in this interface.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                    <h3 className="font-bold text-slate-900">Quick management</h3>
                    <p className="mt-1 text-xs text-slate-500">Open an administration section</p>
                    <div className="mt-5 space-y-2">
                      {navigation.slice(1, 7).map(({ name, icon: Icon }) => (
                        <button
                          key={name}
                          onClick={() => changeSection(name)}
                          className="flex w-full items-center justify-between rounded-xl border border-slate-100 p-3 text-sm font-semibold hover:border-orange-200 hover:bg-orange-50"
                        >
                          <span className="flex items-center gap-3">
                            <Icon size={18} className="text-[#073B74]" />
                            {name}
                          </span>
                          <ArrowUpRight size={16} className="text-slate-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                  <h3 className="font-bold text-slate-900">Recent marketplace activity</h3>
                  <EmptyState label="No live activity loaded" />
                </div>
              </>
            )}

            {section !== 'Overview' && (
              <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
                <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">{section}</h3>
                    <p className="mt-1 text-xs text-slate-500">
                      Marketplace administration
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="relative min-w-0 flex-1 sm:w-64">
                      <Search size={17} className="absolute left-3 top-3 text-slate-400" />
                      <input
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder={`Search ${section.toLowerCase()}...`}
                        className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[#073B74]"
                      />
                    </div>
                    <button
                      onClick={() => window.print()}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-50"
                    >
                      <Download size={16} />
                      Export
                    </button>
                  </div>
                </div>

                {section === 'Settings' ? (
                  <div className="grid gap-4 p-5 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-100 p-5">
                      <ShieldCheck className="mb-3 text-[#073B74]" size={25} />
                      <h4 className="font-bold">Administrator security</h4>
                      <p className="mt-2 text-sm text-slate-500">
                        Your existing admin authentication and passcode controls
                        must remain managed by the secure server.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 p-5">
                      <Bell className="mb-3 text-[#FF7900]" size={25} />
                      <h4 className="font-bold">Marketplace notifications</h4>
                      <p className="mt-2 text-sm text-slate-500">
                        Announcement and notification settings require the
                        existing Firestore settings integration.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 p-5">
                      <Wallet className="mb-3 text-green-600" size={25} />
                      <h4 className="font-bold">Payment configuration</h4>
                      <p className="mt-2 text-sm text-slate-500">
                        Keep payment credentials and Ssentezo configuration
                        on the secure server, never in this page.
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 p-5">
                      <Users className="mb-3 text-purple-600" size={25} />
                      <h4 className="font-bold">Account management</h4>
                      <p className="mt-2 text-sm text-slate-500">
                        Customer suspension and account deletion require
                        protected server-side Firebase Admin operations.
                      </p>
                    </div>
                  </div>
                ) : (
                  <EmptyState label={`No ${section.toLowerCase()} records connected`} />
                )}
              </div>
            )}

            <footer className="mt-8 flex flex-col justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-400 sm:flex-row">
              <span>© {new Date().getFullYear()} KISAKYE DIGITAL GADGETS</span>
              <span className="font-semibold">ADMIN CONTROL CENTRE</span>
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
}
