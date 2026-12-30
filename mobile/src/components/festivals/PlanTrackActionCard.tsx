import React from 'react';
import { View } from 'react-native';
import { useOwnedPlans } from '../planner/Entries';
import { matching } from '../planner/model';
import { Action, Label, useCopy } from '../planner/controls';

export function PlanTrackActionCard({
  festivalId,
  ritualId,
  onPress,
}: {
  festivalId?: number;
  ritualId?: number;
  onPress: (id?: number) => void;
}) {
  const { rows, failed, reload } = useOwnedPlans();
  const { a, t } = useCopy();
  const matches = matching(rows || [], festivalId, ritualId);
  return (
    <View style={{ marginBottom: 16 }}>
      {failed ? (
        <>
          <Label>{a.lookup}</Label>
          <Action title={t.common.retry} onPress={reload} />
        </>
      ) : (
        <Action
          primary
          icon="calendar"
          disabled={!rows}
          title={
            !rows
              ? t.common.loading
              : matches.length > 1
                ? a.choose
                : matches.length
                  ? a.open
                  : a.newPlan
          }
          onPress={() => onPress(matches.length === 1 ? matches[0].id : undefined)}
        />
      )}
      {!failed && !!ritualId && matches.length === 1 && (
        <Action title={a.separate} onPress={() => onPress()} />
      )}
    </View>
  );
}
