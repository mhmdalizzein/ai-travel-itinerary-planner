<?php
// Standalone backend contract check. The private service is stubbed; no paid calls.
declare(strict_types=1);
require __DIR__.'/../../backend/src/bootstrap.php';
require __DIR__.'/../../backend/src/http.php';
require __DIR__.'/../../backend/src/catalog.php';
require __DIR__.'/../../backend/src/trip_details.php';
require __DIR__.'/../../backend/src/plans.php';
require __DIR__.'/../../backend/src/ai_jobs.php';
$input=json_decode(stream_get_contents(STDIN),true,32,JSON_THROW_ON_ERROR);
$stub=['status'=>'succeeded','stage'=>'Ready','result'=>['plan'=>$input]];
function planning_service(string $path, ?array $payload=null): array { global $stub; return str_ends_with($path,'/cancel') ? ['cancelled'=>true] : $stub; }
function check(bool $value,string $message): void {if (!$value) throw new RuntimeException($message);}
function rejects(callable $action,int $status): void { try { $action(); } catch(HttpError $e) { check($e->status===$status,'Wrong rejection status');return;} throw new RuntimeException('Expected rejection'); }
$id=str_repeat('a',48);$pdo=database();
$record=['owner'=>12345,'kind'=>'generate','created'=>time(),'request_id'=>'test-request','original'=>['details'=>$input['details']]];
$_SESSION=['user_id'=>12345,'ai_jobs'=>[$id=>$record]];
check(read_ai_job($pdo,$id)['result']['plan']['planning']['method']==='ai','Completed AI plan did not validate');
$_SESSION['user_id']=67890;rejects(fn()=>read_ai_job($pdo,$id),404);
$_SESSION['user_id']=12345;$_SESSION['ai_jobs'][$id]['created']=time()-901;rejects(fn()=>read_ai_job($pdo,$id),404);
$_SESSION['ai_jobs'][$id]=$record;
check(cancel_ai_job(['request_id'=>'test-request'])['cancelled']===true,'Pending start could not be cancelled by request ID');
$stub['result']['plan']['days'][0]['activities'][0]['start_time']='08:00';rejects(fn()=>read_ai_job($pdo,$id),422);
$stub['result']['plan']=$input;$stub['result']['plan']['details']['currency_code']=$input['details']['currency_code']==='USD'?'EUR':'USD';rejects(fn()=>read_ai_job($pdo,$id),503);
$stub['result']=['kind'=>'proposal','plan'=>$input,'day_number'=>1,'changes'=>[],'mode'=>'ai','message'=>'Check'];
$_SESSION['ai_jobs'][$id]=[...$record,'kind'=>'edit','original'=>['plan'=>$input]];
$stub['result']['plan']['days'][1]['day_title']='Unrequested second day';rejects(fn()=>read_ai_job($pdo,$id),503);
$_SESSION=[];rejects(fn()=>owned_ai_job($id),404);
echo "AI job ownership, completed-result validation, cancellation and unchanged days passed.";
