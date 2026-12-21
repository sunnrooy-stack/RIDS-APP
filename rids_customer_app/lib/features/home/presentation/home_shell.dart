import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/app_strings.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../shared/services/app_providers.dart';
import '../../offers/presentation/offers_screen.dart';
import '../../profile/presentation/account_screen.dart';
import '../../ride_history/presentation/ride_history_screen.dart';
import 'home_screen.dart';

class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key});

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell> {
  int _tabIndex = 0;

  @override
  Widget build(BuildContext context) {
    final lang = ref.watch(languageProvider);
    final isOnlineAsync = ref.watch(isOnlineProvider);
    final isOffline = isOnlineAsync.valueOrNull == false;

    final pages = const [
      HomeScreen(),
      RideHistoryScreen(),
      OffersScreen(),
      AccountScreen(),
    ];

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      body: Column(
        children: [
          if (isOffline)
            Material(
              color: RidsColors.danger,
              child: SafeArea(
                bottom: false,
                child: Padding(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 16,
                    vertical: 6,
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.wifi_off_rounded,
                        color: RidsColors.white,
                        size: 16,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          RidsStrings.t(lang, 'noInternet'),
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          Expanded(
            child: IndexedStack(
              index: _tabIndex,
              children: pages,
            ),
          ),
        ],
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: RidsColors.borderSilver)),
        ),
        child: BottomNavigationBar(
          currentIndex: _tabIndex,
          onTap: (i) => setState(() => _tabIndex = i),
          items: [
            BottomNavigationBarItem(
              icon: const Icon(Icons.home_outlined),
              activeIcon: const Icon(Icons.home_rounded),
              label: RidsStrings.t(lang, 'home'),
            ),
            BottomNavigationBarItem(
              icon: const Icon(Icons.receipt_long_outlined),
              activeIcon: const Icon(Icons.receipt_long_rounded),
              label: RidsStrings.t(lang, 'myRides'),
            ),
            BottomNavigationBarItem(
              icon: const Icon(Icons.local_offer_outlined),
              activeIcon: const Icon(Icons.local_offer_rounded),
              label: RidsStrings.t(lang, 'offers'),
            ),
            BottomNavigationBarItem(
              icon: const Icon(Icons.person_outline_rounded),
              activeIcon: const Icon(Icons.person_rounded),
              label: RidsStrings.t(lang, 'account'),
            ),
          ],
        ),
      ),
    );
  }
}
