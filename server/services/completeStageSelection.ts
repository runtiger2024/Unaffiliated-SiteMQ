import {createCompleteStageBootstrap,type ApprovedCompleteStageBootstrap} from './completeStageBootstrap';
/** Central server-only selection. No env scan, constructor IO, second default singleton or automatic flag. */
export let completeStageRuntime=createCompleteStageBootstrap();
let selected=false;
export function selectCompleteStageRuntime(input?:ApprovedCompleteStageBootstrap){
 if(selected)throw new Error('COMPLETE_STAGE_BOOTSTRAP_ALREADY_SELECTED');
 const runtime=input?createCompleteStageBootstrap(input):completeStageRuntime;
 completeStageRuntime=runtime;selected=true;return runtime;
}
