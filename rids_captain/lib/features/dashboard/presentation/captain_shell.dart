import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/theme/captain_theme.dart';
import '../../earnings/presentation/earnings_screen.dart';
import '../../history/presentation/ride_management_screen.dart';
import '../../profile/presentation/captain_profile_screen.dart';
import '../../subscriptions/presentation/subscriptions_screen.dart';
import 'captain_dashboard_screen.dart';

class CaptainShell extends ConsumerStatefulWidget {
  const CaptainShell({super.key});

  @override
  ConsumerState<CaptainShell> createState() => _CaptainShellState();
}

class _CaptainShellState extends ConsumerState<CaptainShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    const pages = [
      CaptainDashboardScreen(),
      RideManagementScreen(),
      EarningsScreen(),
      SubscriptionsScreen(),
      CaptainProfileScreen(),
    ];

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      body: IndexedStack(index: _tab, children: pages),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          border: Border(top: BorderSide(color: CaptainColors.border)),
        ),
        child: BottomNavigationBar(
          currentIndex: _tab,
          onTap: (i) => setState(() => _tab = i),
          items: const [
            BottomNavigationBarItem(
              icon: Icon(Icons.dashboard_outlined),
              activeIcon: Icon(Icons.dashboard_rounded),
              label: 'Home',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.local_taxi_outlined),
              activeIcon: Icon(Icons.local_taxi_rounded),
              label: 'Rides',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.bar_chart_outlined),
              activeIcon: Icon(Icons.bar_chart_rounded),
              label: 'Earnings',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.workspace_premium_outlined),
              activeIcon: Icon(Icons.workspace_premium_rounded),
              label: 'Subscription',
            ),
            BottomNavigationBarItem(
              icon: Icon(Icons.person_outline_rounded),
              activeIcon: Icon(Icons.person_rounded),
              label: 'Profile',
            ),
          ],
        ),
      ),
    );
  }
}
